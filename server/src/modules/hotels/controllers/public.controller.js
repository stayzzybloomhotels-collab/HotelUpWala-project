import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { Hotel, City, Category, Amenity, Banner, Coupon, Faq, CMSPage, ContactMessage } from '../../../models/index.js';
import { PROPERTY_TYPES } from '../../../constants/index.js';
import { getSettings } from '../../../services/settingsService.js';
import * as hotels from '../services/hotel.service.js';
import { notifyAdmins } from '../../notifications/services/notification.service.js';
import { sendToSupport } from '../../../services/emailService.js';
import { buildSitemapXml, SITE_ORIGIN } from '../services/sitemap.service.js';
import { hotelSeoMetadata, listingSeoMetadata, pageSeoMetadata, prerenderHtml } from '../services/seo.service.js';

export const sitemap = asyncHandler(async (_req, res) => {
  const [hotels, cityRows] = await Promise.all([
    Hotel.find(Hotel.publicFilter()).select('slug updatedAt').sort({ slug: 1 }).lean(),
    Hotel.aggregate([
      { $match: Hotel.publicFilter() },
      { $group: { _id: '$cityKey', hotelCount: { $sum: 1 }, lastmod: { $max: '$updatedAt' } } },
    ]),
  ]);
  const activeCities = await City.find({ active: true }).select('key').lean();
  const counts = new Map(cityRows.map((city) => [city._id, city]));
  const cities = activeCities
    .map((city) => {
      const count = counts.get(city.key);
      return count ? { key: city.key, hotelCount: count.hotelCount, lastmod: count.lastmod } : null;
    })
    .filter(Boolean);

  res
    .status(200)
    .type('application/xml')
    .set('Cache-Control', 'public, max-age=60, stale-while-revalidate=60')
    .send(buildSitemapXml({ hotels, cities }));
});

export const robots = (_req, res) => {
  res
    .status(200)
    .type('text/plain')
    .set('Cache-Control', 'public, max-age=3600')
    .send([
      'User-agent: *',
      'Allow: /',
      'Disallow: /api/',
      'Disallow: /admin/',
      'Disallow: /vendor/',
      'Disallow: /account',
      'Disallow: /addresses',
      'Disallow: /bookings',
      'Disallow: /checkout',
      'Disallow: /login',
      'Disallow: /my-bookings',
      'Disallow: /notifications',
      'Disallow: /payment/',
      'Disallow: /profile',
      'Disallow: /register',
      'Disallow: /reviews',
      'Disallow: /support',
      'Disallow: /wishlist',
      `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
      '',
    ].join('\n'));
};

export const prerenderHotel = asyncHandler(async (req, res) => {
  try {
    const hotel = await hotels.findPublicHotel(req.valid?.params?.slug || req.params.slug);
    const seo = hotelSeoMetadata(hotel);
    res.status(200).type('html').set('Cache-Control', 'public, max-age=300').send(prerenderHtml({
      ...seo,
      heading: hotel.hotelName,
      body: hotel.description || `${hotel.hotelName}${hotel.city ? ` in ${hotel.city}` : ''}`,
    }));
  } catch (error) {
    if (error?.statusCode && error.statusCode !== 404) throw error;
    const slug = req.valid?.params?.slug || req.params.slug;
    const canonical = `https://www.hotelupwala.com/hotels/${encodeURIComponent(slug)}`;
    res.status(404).type('html').set('Cache-Control', 'no-store').send(prerenderHtml({
      title: 'Hotel not found | HotelUpWala',
      description: 'This hotel page is not available on HotelUpWala.',
      canonical,
      robots: 'noindex,follow',
      heading: 'Hotel not found',
      body: 'This hotel is unavailable or may have been removed.',
    }));
  }
});

export const prerenderListing = asyncHandler(async (req, res) => {
  const cityKey = String(req.query.city || '').trim();
  let cityName = '';
  if (cityKey) {
    const city = await City.findOne({ active: true, key: cityKey.toLowerCase() }).select('name').lean();
    if (city) cityName = city.name;
  }
  const onlyCity = cityName && Object.keys(req.query).length === 1;
  const seo = onlyCity ? listingSeoMetadata(cityName, cityKey) : listingSeoMetadata('');
  if (!onlyCity) Object.assign(seo, { canonical: `${SEO_SITE_ORIGIN}/hotels`, robots: 'noindex,follow' });
  res.status(200).type('html').set('Cache-Control', 'public, max-age=300').send(prerenderHtml({
    ...seo,
    heading: onlyCity ? `Hotels in ${cityName}` : 'Explore Hotels',
  }));
});

export const prerenderPage = asyncHandler(async (req, res) => {
  const path = String(req.query.path || '/');
  const seo = pageSeoMetadata(path);
  res.status(200).type('html').set('Cache-Control', 'public, max-age=300').send(prerenderHtml({
    ...seo,
    heading: seo.title,
  }));
});

export const search = asyncHandler(async (req, res) => {
  const r = await hotels.searchHotels(req.valid.query);
  paginated(res, r.items, { page: r.page, limit: r.limit, total: r.total });
});
export const details = asyncHandler(async (req, res) => ok(res, await hotels.getHotelDetails(req.valid.params.idOrSlug, req.valid.query)));
export const hotelReviews = asyncHandler(async (req, res) => {
  const h = await hotels.findPublicHotel(req.valid.params.idOrSlug);
  const { page, limit } = req.valid.query;
  const r = await hotels.listHotelReviews(h._id, { page, limit });
  paginated(res, r.items, { page, limit, total: r.total });
});

const publicHotelStats = async () => {
  const [stats] = await Hotel.aggregate([
    { $match: Hotel.publicFilter() },
    { $facet: {
      dimensions: [
        { $group: {
          _id: { category: '$category', propertyType: '$propertyType', coupleFriendly: '$coupleFriendly' },
          hotels: { $sum: 1 },
        } },
      ],
      cities: [
        { $group: { _id: '$cityKey', name: { $first: '$city' }, state: { $first: '$state' }, hotels: { $sum: 1 }, from: { $min: '$startingPrice' } } },
      ],
    } },
  ]);
  return {
    dimensions: stats?.dimensions || [],
    cities: new Map((stats?.cities || []).map((city) => [city._id, city])),
  };
};
export const cities = asyncHandler(async (_req, res) => {
  const [list, stats] = await Promise.all([
    City.find({ active: true }).sort({ order: 1, name: 1 }).lean(),
    publicHotelStats(),
  ]);
  const counts = stats.cities;
  ok(res, list.map((c) => ({ id: c._id, name: c.name, state: c.state, image: c.image?.url, popular: c.popular, hotels: counts.get(c.key)?.hotels || 0, startingPrice: counts.get(c.key)?.from || null })));
});

function countForMatch(dimensions, field, value) {
  if (field === 'coupleFriendly') {
    return dimensions.reduce((total, row) => total + (row._id.coupleFriendly ? row.hotels : 0), 0);
  }
  if (field === 'propertyType') {
    return dimensions.reduce((total, row) => total + (row._id.propertyType === value ? row.hotels : 0), 0);
  }
  return dimensions.reduce((total, row) => total + (String(row._id.category) === String(value) ? row.hotels : 0), 0);
}
function categoryList(cats, dimensions) {
  return cats.filter((category) => category.active).map((c) => {
    const m = c.match || { field: 'category' };
    return { id: c._id, name: c.name, slug: c.slug, icon: c.icon, image: c.image?.url, description: c.description, match: m, order: c.order, hotels: countForMatch(dimensions, m.field, m.field === 'category' ? c._id : m.value) };
  });
}
function propertyTypeList(allCats, dimensions) {
  const catByType = new Map(allCats.filter((c) => c.match?.field === 'propertyType').map((c) => [c.match.value, c]));
  return PROPERTY_TYPES
    .map((type, index) => {
      const cat = catByType.get(type);
      if (cat && cat.active === false) return null;
      return {
        type,
        name: cat?.name || type,
        slug: cat?.slug,
        icon: cat?.icon,
        image: cat?.image?.url,
        description: cat?.description,
        order: Number.isInteger(cat?.order) ? cat.order : index,
        hotels: countForMatch(dimensions, 'propertyType', type),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);
}
export const categories = asyncHandler(async (_req, res) => {
  const [cats, stats] = await Promise.all([
    Category.find({ active: true }).sort({ order: 1 }).lean(),
    publicHotelStats(),
  ]);
  ok(res, categoryList(cats, stats.dimensions));
});
export const amenities = asyncHandler(async (_req, res) => ok(res, await Amenity.find({ active: true }).sort({ order: 1 }).select('name slug icon group type filterable').lean()));
const activeOffers = (now) => Coupon.find({
  active: true,
  isPublic: true,
  $and: [
    { $or: [{ validFrom: null }, { validFrom: { $lte: now } }] },
    { $or: [{ validTill: null }, { validTill: { $gte: now } }] },
    { $or: [{ usageLimit: null }, { usageLimit: { $exists: false } }, { $expr: { $lt: ['$usedCount', '$usageLimit'] } }] },
  ],
}).select('code title description discountType value maxDiscount minBookingAmount validTill firstBookingOnly weekendOnly').lean();
export const offers = asyncHandler(async (_req, res) => ok(res, await activeOffers(new Date())));
export const faqs = asyncHandler(async (_req, res) => ok(res, await Faq.find({ active: true }).sort({ category: 1, order: 1 }).select('question answer category').lean()));
export const cms = asyncHandler(async (req, res) => {
  const p = await CMSPage.findOne({ slug: req.valid.params.slug.toLowerCase(), published: true }).select('-updatedBy').lean();
  if (!p) throw ApiError.notFound('Page not found');
  ok(res, { ...p, image: p.image?.url ? { url: p.image.url } : undefined });
});
export const banners = asyncHandler(async (req, res) => {
  const now = new Date();
  ok(res, await Banner.find({ active: true, ...(req.valid.query.placement ? { placement: req.valid.query.placement } : {}), $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }] }).sort({ order: 1 }).lean());
});

/** Homepage payload contains only currently publishable platform content and public hotel data. */
export const home = asyncHandler(async (_req, res) => {
  const now = new Date();
  const [featured, popular, cityList, allActiveCities, allCategories, hotelStats, banners, page, about, offerList, settings] = await Promise.all([
    Hotel.find({ ...Hotel.publicFilter(), featured: true }).sort({ featuredOrder: 1, averageRating: -1 }).limit(8).populate('category', 'name slug').populate('amenities', 'name').lean(),
    Hotel.find(Hotel.publicFilter()).sort({ featured: -1, featuredOrder: 1, averageRating: -1, totalReviews: -1 }).limit(8).populate('category', 'name slug').populate('amenities', 'name').lean(),
    City.find({ active: true, popular: true }).sort({ order: 1, name: 1 }).limit(12).lean(),
    City.find({ active: true }).sort({ order: 1, name: 1 }).lean(),
    Category.find().sort({ order: 1 }).lean(),
    publicHotelStats(),
    Banner.find({ active: true, $and: [{ $or: [{ startsAt: null }, { startsAt: { $lte: now } }] }, { $or: [{ endsAt: null }, { endsAt: { $gte: now } }] }] }).sort({ order: 1 }).limit(30).lean(),
    CMSPage.findOne({ slug: 'home', published: true }).lean(),
    CMSPage.findOne({ slug: 'about', published: true }).select('-updatedBy').lean(),
    activeOffers(now),
    getSettings(),
  ]);
  const counts = hotelStats.cities;
  const cats = categoryList(allCategories, hotelStats.dimensions);
  const propertyTypes = propertyTypeList(allCategories, hotelStats.dimensions);

  const locationMap = new Map();
  allActiveCities.forEach((c) => {
    locationMap.set(c.key, { name: c.name, key: c.key, state: c.state, hotels: counts.get(c.key)?.hotels || 0 });
  });
  counts.forEach((entry, key) => {
    if (!locationMap.has(key) && entry.name) {
      locationMap.set(key, { name: entry.name, key, state: entry.state, hotels: entry.hotels || 0 });
    }
  });

  ok(res, {
    featuredHotels: featured.map((h) => hotels.hotelCard(h)),
    popularHotels: popular.map((h) => hotels.hotelCard(h)),
    destinations: cityList.map((c) => ({ id: c._id, name: c.name, key: c.key, state: c.state, description: c.description, image: c.image?.url, hotels: counts.get(c.key)?.hotels || 0, startingPrice: counts.get(c.key)?.from || null })),
    locations: [...locationMap.values()].sort((a, b) => b.hotels - a.hotels || a.name.localeCompare(b.name)),
    categories: cats,
    propertyTypes,
    banners: banners.map((b) => ({
      id: b._id,
      title: b.title,
      subtitle: b.subtitle,
      buttonText: b.buttonText,
      linkUrl: b.linkUrl,
      placement: b.placement,
      couponCode: b.couponCode,
      image: b.image?.url,
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      order: b.order,
      active: b.active,
    })),
    sections: page?.sections || [],
    heroTitle: page?.heroTitle || '',
    heroSubtitle: page?.heroSubtitle || '',
    heroIntervalMs: page?.heroIntervalMs || 4500,
    offers: offerList,
    about: about ? { title: about.title, content: about.content, image: about.image?.url ? { url: about.image.url } : undefined, sections: about.sections || [] } : null,
    contact: settings?.contact ? { phone: settings.contact.phone || '', email: settings.contact.email || '', address: settings.contact.address || '' } : null,
  });
});

export const contact = asyncHandler(async (req, res) => {
  const m = await ContactMessage.create({ ...req.valid.body, ip: req.ip });
  await notifyAdmins({ type: 'contact_message', title: 'New contact message', message: m.subject || 'Contact form', data: { id: m._id } });
  // Not awaited: the enquiry is already saved, and a slow mail provider must not delay the visitor.
  const { name, email, mobile, subject, message } = req.valid.body;
  void sendToSupport({
    subject: `Website enquiry: ${subject}`,
    replyTo: email,
    fields: { Name: name, Email: email, Mobile: mobile, Subject: subject, Message: message },
  });
  created(res, { received: true, reference: m._id });
});
export const newsletter = asyncHandler(async (req, res) => {
  const result = await ContactMessage.updateOne(
    { email: req.valid.body.email, subject: 'Newsletter subscription' },
    { $setOnInsert: { name: 'Subscriber', email: req.valid.body.email, subject: 'Newsletter subscription', message: 'Subscribe me to the newsletter', ip: req.ip } },
    { upsert: true },
  );
  const alreadySubscribed = Boolean(result.matchedCount > 0 && !result.upsertedCount);
  ok(res, { subscribed: true, alreadySubscribed });
});

// ---------- availability (public) ----------
import { Room as RoomModel, RoomInventory as Inv } from '../../../models/index.js';
import { parseStay, roomFits, findPublicHotel } from '../services/hotel.service.js';
import { checkAvailability } from '../../inventory/services/inventory.service.js';
import { eachNight, parseDateOnly as pd, toISODate, addDays as ad, todayIST as tIST } from '../../../utils/dates.js';
import { round2 } from '../../../utils/money.js';

async function publicRoom(idOrSlug, roomId) {
  const hotel = await findPublicHotel(idOrSlug);
  const room = await RoomModel.findOne({ _id: roomId, hotelId: hotel._id, active: true, deletedAt: null }).lean();
  if (!room) throw ApiError.notFound('Room not found', 'ROOM_NOT_FOUND');
  return { hotel, room };
}
/** Availability of one room type for a stay: every night from check-in (inclusive) to check-out (exclusive). */
export const roomAvailability = asyncHandler(async (req, res) => {
  const q = req.valid.query;
  const { room } = await publicRoom(req.valid.params.idOrSlug, req.valid.params.roomId);
  const stay = await parseStay(q);
  const nights = eachNight(stay.ci, stay.co);
  const fits = roomFits(room, q);
  const a = fits ? await checkAvailability(room._id, nights, q.rooms) : { available: false, rows: [], minAvailable: 0, soldOutDates: [] };
  const minNightsOk = a.rows.every((r) => r.minNights <= nights.length);
  ok(res, {
    roomId: room._id, available: fits && a.available && minNightsOk, fitsParty: fits, minNightsSatisfied: minNightsOk, roomsLeft: a.available ? a.minAvailable : 0, nights: nights.length,
    soldOutDates: a.soldOutDates.map(toISODate), nightly: a.rows.map((r) => ({ date: toISODate(r.date), price: r.price, availableRooms: r.availableRooms })),
    roomChargesForStay: a.available ? round2(a.rows.reduce((s, r) => s + r.price, 0) * q.rooms) : null,
  });
});
/** Month calendar for date pickers: per date price and whether at least one room is free. */
export const roomMonth = asyncHandler(async (req, res) => {
  const { room } = await publicRoom(req.valid.params.idOrSlug, req.valid.params.roomId);
  const [y, m] = req.valid.query.month.split('-').map(Number);
  const from = new Date(Date.UTC(y, m - 1, 1)); const to = new Date(Date.UTC(y, m, 1));
  const rows = await Inv.find({ roomId: room._id, date: { $gte: from < tIST() ? tIST() : from, $lt: to } }).sort({ date: 1 }).lean();
  ok(res, rows.map((r) => ({ date: toISODate(r.date), available: r.status === 'open' && r.availableRooms > 0, roomsLeft: r.status === 'open' ? r.availableRooms : 0, price: r.price })));
});