import mongoose from 'mongoose';
import { Hotel, Room, RoomInventory, Category, Amenity, Vendor, Review } from '../../../models/index.js';
import ApiError from '../../../utils/ApiError.js';
import { escapeRegex } from '../../../utils/slug.js';
import { parseDateOnly, nightsBetween, eachNight, todayIST, addDays } from '../../../utils/dates.js';
import { round2 } from '../../../utils/money.js';
import { getSettings } from '../../../services/settingsService.js';
import { checkAvailability } from '../../inventory/services/inventory.service.js';
import { distributeRoomGuests } from '../../../utils/roomGuests.js';
import { standardPolicy } from '../../bookings/services/cancellation.service.js';

/** Validates a stay request and returns normalised dates. */
export async function parseStay({ checkIn, checkOut }) {
  if (!checkIn) return null;
  const s = await getSettings();
  const ci = parseDateOnly(checkIn); const co = parseDateOnly(checkOut);
  const today = todayIST();
  if (ci < today) throw ApiError.badRequest('Check-in cannot be in the past', 'INVALID_DATES');
  if (co <= ci) throw ApiError.badRequest('Check-out must be after check-in', 'INVALID_DATES');
  const nights = nightsBetween(ci, co);
  if (nights > s.maxStayNights) throw ApiError.badRequest(`Maximum stay is ${s.maxStayNights} nights`, 'INVALID_DATES');
  if (ci > addDays(today, s.maxAdvanceDays)) throw ApiError.badRequest(`Bookings open only ${s.maxAdvanceDays} days ahead`, 'INVALID_DATES');
  return { ci, co, nights };
}

export const roomFits = (room, { adults, children, rooms, roomGuests }) => {
  const guestsByRoom = roomGuests || distributeRoomGuests({ adults, children, rooms });
  return guestsByRoom.length === rooms && guestsByRoom.every((guests) => (
    guests.adults <= room.maxAdults
    && guests.adults + guests.children <= room.maxGuests
    && guests.children <= room.maxChildren
  ));
};

const vendorPublic = (v) => (v ? { id: v._id, businessName: v.businessName, city: v.businessAddress?.city, rating: v.rating, about: v.about, logo: v.logo?.url } : undefined);

export function hotelCard(h, extra = {}) {
  return {
    id: h._id, slug: h.slug, hotelName: h.hotelName, city: h.city, state: h.state, locality: h.address?.locality, propertyType: h.propertyType, starRating: h.starRating,
    category: h.category?.name ? { id: h.category._id, name: h.category.name, slug: h.category.slug } : h.category,
    image: h.images?.find((i) => i.isPrimary)?.url || h.images?.[0]?.url, images: (h.images || []).slice(0, 3).map((i) => i.url),
    amenities: (h.amenities || []).slice(0, 6).map((a) => (a.name ? a.name : a)),
    facilities: (h.facilities || []).slice(0, 4),
    averageRating: h.averageRating, totalReviews: h.totalReviews, freeCancellation: h.cancellationPolicy?.type !== 'non_refundable',
    coupleFriendly: h.coupleFriendly, featured: h.featured, startingPrice: h.startingPrice, instantBooking: h.instantBooking,
    latitude: h.latitude, longitude: h.longitude, managedBy: vendorPublic(h.vendor), ...extra,
  };
}

async function categoryFilter(slug) {
  const cat = await Category.findOne({ slug: String(slug).toLowerCase(), active: true }).lean();
  if (!cat) return { _id: { $in: [] } }; // unknown category => no results (never "everything")
  const m = cat.match || { field: 'category' };
  if (m.field === 'coupleFriendly') return { coupleFriendly: true };
  if (m.field === 'propertyType') return { propertyType: m.value };
  return { category: cat._id };
}

const SORTS = {
  recommended: { featured: -1, averageRating: -1, totalReviews: -1, _id: 1 }, price_asc: { startingPrice: 1, _id: 1 }, price_desc: { startingPrice: -1, _id: 1 },
  rating: { averageRating: -1, totalReviews: -1, _id: 1 }, reviews: { totalReviews: -1, _id: 1 }, newest: { createdAt: -1, _id: 1 },
};

// Free-text place used by the chat assistant: "Sector 62, Noida" must match every part,
// each against any of the city, area, street, state, pincode or hotel name.
const PLACE_ALIASES = [['gurgaon', 'gurugram'], ['bangalore', 'bengaluru'], ['bombay', 'mumbai'], ['calcutta', 'kolkata'], ['banaras', 'varanasi']];
const PLACE_FIELDS = ['city', 'state', 'address.locality', 'address.line1', 'address.line2', 'postalCode', 'hotelName'];

export function locationFilter(location) {
  return String(location).split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
    const names = PLACE_ALIASES.find((group) => group.includes(part.toLowerCase())) || [part];
    // Whole words only, so "Sector 5" does not match "Sector 50".
    const pattern = new RegExp(`(^|\\W)(${names.map(escapeRegex).join('|')})(\\W|$)`, 'i');
    return { $or: PLACE_FIELDS.map((field) => ({ [field]: pattern })) };
  });
}

export async function searchHotels(q) {
  const stay = await parseStay(q);
  const filter = { ...Hotel.publicFilter() };
  if (q.city) filter.cityKey = q.city.trim().toLowerCase();
  // Not accepted by the public /hotels API (its schema is strict); set only by the chat assistant.
  if (q.location) filter.$and = locationFilter(q.location);
  if (q.q) filter.hotelName = { $regex: escapeRegex(q.q), $options: 'i' };
  if (q.stars?.length) filter.starRating = { $in: q.stars.map(Number).filter((n) => n >= 1 && n <= 5) };
  else if (q.minStars) filter.starRating = { $gte: q.minStars };
  if (q.propertyType?.length) filter.propertyType = { $in: q.propertyType };
  if (q.minRating) filter.averageRating = { $gte: q.minRating };
  if (q.freeCancellation) filter['cancellationPolicy.type'] = { $ne: 'non_refundable' };
  if (q.coupleFriendly) filter.coupleFriendly = true;
  if (q.category) Object.assign(filter, await categoryFilter(q.category));
  if (q.amenities?.length) {
    const found = await Amenity.find({ slug: { $in: q.amenities.map((s) => s.toLowerCase()) }, active: true }).select('_id').lean();
    if (found.length !== new Set(q.amenities).size) return { items: [], total: 0, page: q.page, limit: q.limit }; // unknown amenity => nothing matches
    filter.amenities = { $all: found.map((a) => a._id) };
  }
  const priceRange = (p) => (q.minPrice === undefined || p >= q.minPrice) && (q.maxPrice === undefined || p <= q.maxPrice);
  const skip = (q.page - 1) * q.limit;
  const populate = [{ path: 'category', select: 'name slug' }, { path: 'amenities', select: 'name slug' }];

  if (!stay) { // no dates: browse mode using denormalised startingPrice
    if (q.minPrice !== undefined || q.maxPrice !== undefined) filter.startingPrice = { ...(q.minPrice !== undefined && { $gte: q.minPrice }), ...(q.maxPrice !== undefined && { $lte: q.maxPrice }) };
    const [docs, total] = await Promise.all([
      Hotel.find(filter).sort(SORTS[q.sort]).skip(skip).limit(q.limit).populate(populate).lean(),
      Hotel.countDocuments(filter),
    ]);
    const vendors = await vendorMap(docs);
    return { items: docs.map((h) => hotelCard({ ...h, vendor: vendors.get(String(h.vendorId)) }, { availabilityChecked: false })), total, page: q.page, limit: q.limit };
  }

  // dates given: only hotels with at least one room type free for EVERY night and large enough for the party
  const candidates = await Hotel.find(filter).select('_id').limit(1000).lean();
  if (!candidates.length) return { items: [], total: 0, page: q.page, limit: q.limit };
  const nightsList = eachNight(stay.ci, stay.co);
  const roomGuests = q.roomGuests || distributeRoomGuests(q);
  const maxAdultsPerRoom = Math.max(...roomGuests.map((room) => room.adults));
  const maxChildrenPerRoom = Math.max(...roomGuests.map((room) => room.children));
  const maxGuestsPerRoom = Math.max(...roomGuests.map((room) => room.adults + room.children));
  const agg = await RoomInventory.aggregate([
    { $match: { hotelId: { $in: candidates.map((c) => c._id) }, date: { $gte: stay.ci, $lt: stay.co }, status: 'open', availableRooms: { $gte: q.rooms } } },
    { $group: { _id: '$roomId', hotelId: { $first: '$hotelId' }, nights: { $sum: 1 }, total: { $sum: '$price' }, minLeft: { $min: '$availableRooms' } } },
    { $match: { nights: nightsList.length } },
    { $lookup: { from: Room.collection.name, localField: '_id', foreignField: '_id', as: 'room' } },
    { $unwind: '$room' },
    { $match: { 'room.active': true, 'room.deletedAt': null,
      $expr: { $and: [
        { $gte: ['$room.maxAdults', maxAdultsPerRoom] },
        { $gte: ['$room.maxGuests', maxGuestsPerRoom] },
        { $gte: ['$room.maxChildren', maxChildrenPerRoom] },
      ] } } },
    { $group: { _id: '$hotelId', minTotal: { $min: '$total' }, roomTypesAvailable: { $sum: 1 } } },
  ]);
  const avail = new Map(agg.map((a) => [String(a._id), { pricePerNight: round2(a.minTotal / nightsList.length), roomTypesAvailable: a.roomTypesAvailable }]));
  const ids = [...avail.entries()].filter(([, a]) => priceRange(a.pricePerNight)).map(([id]) => new mongoose.Types.ObjectId(id));
  let docs = await Hotel.find({ ...filter, _id: { $in: ids } }).populate(populate).lean();
  const key = { price_asc: (h) => avail.get(String(h._id)).pricePerNight, price_desc: (h) => -avail.get(String(h._id)).pricePerNight }[q.sort];
  if (key) docs.sort((a, b) => key(a) - key(b));
  else docs.sort((a, b) => (b.featured - a.featured) || (q.sort === 'newest' ? b.createdAt - a.createdAt : (b.averageRating - a.averageRating) || (b.totalReviews - a.totalReviews)));
  const total = docs.length;
  docs = docs.slice(skip, skip + q.limit);
  const vendors = await vendorMap(docs);
  return {
    items: docs.map((h) => hotelCard({ ...h, vendor: vendors.get(String(h.vendorId)) }, { availabilityChecked: true, available: true, pricePerNight: avail.get(String(h._id)).pricePerNight, roomTypesAvailable: avail.get(String(h._id)).roomTypesAvailable })),
    total, page: q.page, limit: q.limit,
  };
}

async function vendorMap(hotels) {
  const vs = await Vendor.find({ _id: { $in: [...new Set(hotels.map((h) => String(h.vendorId)))] } }).select('businessName businessAddress rating about logo').lean();
  return new Map(vs.map((v) => [String(v._id), v]));
}

export async function findPublicHotel(idOrSlug) {
  const byId = /^[a-f\d]{24}$/i.test(idOrSlug);
  const h = await Hotel.findOne({ ...Hotel.publicFilter(), ...(byId ? { _id: idOrSlug } : { slug: idOrSlug.toLowerCase() }) })
    .populate([{ path: 'category', select: 'name slug' }, { path: 'amenities', select: 'name slug icon' }]).lean();
  if (!h) throw ApiError.notFound('Hotel not found', 'HOTEL_NOT_FOUND');
  return h;
}

/** Hotel details + its rooms (with availability and stay pricing when dates are supplied). Private contact data is never included. */
export async function getHotelDetails(idOrSlug, q) {
  const h = await findPublicHotel(idOrSlug);
  const stay = await parseStay(q);
  const [vendor, rooms, settings] = await Promise.all([
    Vendor.findById(h.vendorId).select('businessName businessAddress rating about logo').lean(),
    Room.find({ hotelId: h._id, active: true, deletedAt: null }).populate('amenities', 'name slug icon').sort({ basePrice: 1 }).lean(),
    getSettings(),
  ]);
  const nights = stay ? eachNight(stay.ci, stay.co) : null;
  const out = await Promise.all(rooms.map(async (r) => {
    const base = {
      id: r._id, roomName: r.roomName, roomDescription: r.roomDescription, bedType: r.bedType, roomSize: r.roomSize, maxAdults: r.maxAdults, maxChildren: r.maxChildren, maxGuests: r.maxGuests,
      baseOccupancy: r.baseOccupancy, mealPlan: r.mealPlan, amenities: r.amenities?.map((a) => a.name), images: r.images?.map((i) => i.url), basePrice: r.basePrice, compareAtPrice: r.compareAtPrice, extraGuestPrice: r.extraGuestPrice,
      cancellationPolicy: standardPolicy(r.cancellationPolicy || h.cancellationPolicy),
    };
    if (nights) {
      const fits = roomFits(r, q);
      const a = fits ? await checkAvailability(r._id, nights, q.rooms) : { available: false, rows: [], minAvailable: 0, soldOutDates: [] };
      const roomCharges = a.available ? round2(a.rows.reduce((s, x) => s + x.price, 0) * q.rooms) : null;
      const minNights = Math.max(1, ...a.rows.map((x) => x.minNights || 1));
      Object.assign(base, {
        minNights, fitsParty: fits, available: fits && a.available && minNights <= nights.length, roomsLeft: a.available ? a.minAvailable : 0,
        nights: nights.length, pricePerNight: roomCharges ? round2(roomCharges / q.rooms / nights.length) : null, roomChargesForStay: roomCharges,
      });
    }
    return base;
  }));
  const [similar, ratings] = await Promise.all([
    Hotel.find({ ...Hotel.publicFilter(), cityKey: h.cityKey, _id: { $ne: h._id } })
      .sort({ featured: -1, averageRating: -1 }).limit(4)
      .populate('category', 'name slug').populate('amenities', 'name').lean(),
    // $avg skips missing values, so a category nobody rated comes back null.
    Review.aggregate([
      { $match: { hotelId: h._id, status: 'approved', seed: { $ne: true } } },
      { $group: { _id: null, cleanliness: { $avg: '$subRatings.cleanliness' }, service: { $avg: '$subRatings.service' }, location: { $avg: '$subRatings.location' }, value: { $avg: '$subRatings.value' } } },
    ]),
  ]);
  const categoryRatings = Object.fromEntries(Object.entries(ratings[0] || {})
    .filter(([key, v]) => key !== '_id' && typeof v === 'number').map(([key, v]) => [key, Math.round(v * 10) / 10]));
  // Explicit whitelist: nothing internal (contact details, review flags, vendor ids, seed markers) can leak by accident.
  return {
    id: h._id, slug: h.slug, hotelName: h.hotelName, description: h.description, highlights: h.highlights, category: h.category, propertyType: h.propertyType,
    address: h.address, city: h.city, state: h.state, country: h.country, postalCode: h.postalCode, latitude: h.latitude, longitude: h.longitude, starRating: h.starRating,
    images: (h.images || []).map((i) => ({ url: i.url, alt: i.alt, isPrimary: i.isPrimary, order: i.order })), amenities: h.amenities, facilities: h.facilities,
    checkInTime: h.checkInTime, checkOutTime: h.checkOutTime,
    policies: {
      idRequired: h.policies?.idRequired,
      petsAllowed: h.policies?.petsAllowed,
      smokingAllowed: h.policies?.smokingAllowed,
      other: h.policies?.other || [],
    },
    platformPolicies: {
      childPolicyText: settings.childPolicyText || '',
      extraBedPolicyText: settings.extraBedPolicyText || '',
    },
    cancellationPolicy: standardPolicy(h.cancellationPolicy),
    instantBooking: h.instantBooking,
    coupleFriendly: h.coupleFriendly, featured: h.featured, averageRating: h.averageRating, totalReviews: h.totalReviews, startingPrice: h.startingPrice,
    managedBy: vendorPublic(vendor), rooms: out,
    categoryRatings, similarHotels: similar.map((x) => hotelCard(x)),
    stay: stay ? { checkIn: q.checkIn, checkOut: q.checkOut, nights: stay.nights, rooms: q.rooms, adults: q.adults, children: q.children, roomGuests: q.roomGuests } : undefined,
  };
}

export async function listHotelReviews(hotelId, { page, limit }) {
  const filter = { hotelId, status: 'approved', seed: { $ne: true } };
  const [items, total] = await Promise.all([
    Review.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('customerId', 'name profileImage').lean(),
    Review.countDocuments(filter),
  ]);
  return { items: items.map((r) => ({ id: r._id, rating: r.rating, title: r.title, comment: r.comment, subRatings: r.subRatings, verifiedStay: r.verifiedStay, vendorReply: r.vendorReply, createdAt: r.createdAt, author: { name: r.customerId?.name?.split(' ')[0] + (r.customerId?.name?.split(' ')[1] ? ` ${r.customerId.name.split(' ')[1][0]}.` : ''), image: r.customerId?.profileImage?.url } })), total };
}

export async function refreshStartingPrice(hotelId) {
  const r = await Room.find({ hotelId, active: true, deletedAt: null }).select('basePrice').lean();
  const min = r.length ? Math.min(...r.map((x) => x.basePrice)) : 0;
  await Hotel.updateOne({ _id: hotelId }, { $set: { startingPrice: min } });
  return min;
}

export async function recomputeHotelRating(hotelId) {
  const hotel = await Hotel.findById(hotelId).select('ratingBase').lean();
  const agg = await Review.aggregate([{ $match: { hotelId: new mongoose.Types.ObjectId(hotelId), status: 'approved', seed: { $ne: true } } }, { $group: { _id: null, sum: { $sum: '$rating' }, n: { $sum: 1 } } }]);
  const n = agg[0]?.n || 0; const sum10 = (agg[0]?.sum || 0) * 2;
  const baseN = hotel?.ratingBase?.count || 0; const baseR = hotel?.ratingBase?.rating || 0;
  const total = n + baseN;
  const avg = total ? round2((sum10 + baseR * baseN) / total) : 0;
  await Hotel.updateOne({ _id: hotelId }, { $set: { averageRating: avg, totalReviews: total } });
  return { averageRating: avg, totalReviews: total };
}