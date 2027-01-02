import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { Hotel, Room, Category, Amenity, RoomInventory } from '../../../models/index.js';
import { slugify } from '../../../utils/slug.js';
import { normalizePolicy } from '../../../utils/policy.js';
import { saveFile, deleteFile } from '../../../services/storageService.js';
import { ensureInventory, updateDates } from '../../inventory/services/inventory.service.js';
import { refreshStartingPrice } from '../services/hotel.service.js';
import { notifyAdmins } from '../../notifications/services/notification.service.js';
import { audit } from '../../audit/services/audit.service.js';
import { getPagination } from '../../../utils/pagination.js';
import { addDays, todayIST, eachDay } from '../../../utils/dates.js';
import { getSettings } from '../../../services/settingsService.js';
import { HOTEL_STATUS } from '../../../constants/index.js';
import { escapeRegex } from '../../../utils/slug.js';
import { vendorOwnsHotel } from '../../../middlewares/auth.js';
import { ROLES } from '../../../constants/index.js';
import { assertUniqueProperty } from '../services/propertyIdentity.js';
import { assertCompareAtPrice, assertMinimumRoomPrice, exceedsPriceChangeLimit } from '../../../utils/rateRules.js';

const DAILY_ROOM_FIELDS = new Set(['basePrice', 'extraGuestPrice', 'totalRooms']);

function assertEditableListing(hotel) {
  if (![HOTEL_STATUS.DRAFT, HOTEL_STATUS.REJECTED].includes(hotel.approvalStatus)) {
    throw ApiError.conflict('Submitted properties are read-only for vendors. Request a correction through support.', 'PROPERTY_LOCKED');
  }
}

/** Object-level authorisation: a hotel is only ever loaded through the authenticated vendor's id. 404 (not 403) so existence is not leaked. */
export async function ownedHotel(req, id) {
  const h = await Hotel.findOne({ _id: id, vendorId: req.vendor._id, deletedAt: null });
  if (!h) throw ApiError.notFound('Hotel not found', 'HOTEL_NOT_FOUND');
  if (!vendorOwnsHotel(req, h._id)) throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
  return h;
}
export async function ownedRoom(req, id) {
  const r = await Room.findOne({ _id: id, vendorId: req.vendor._id, deletedAt: null });
  if (!r) throw ApiError.notFound('Room not found', 'ROOM_NOT_FOUND');
  if (!vendorOwnsHotel(req, r.hotelId)) throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
  return r;
}

async function uniqueSlug(name, city) {
  const base = slugify(`${name} ${city}`);
  for (let i = 0; i < 5; i += 1) {
    const slug = i === 0 ? base : `${base}-${crypto.randomBytes(2).toString('hex')}`;
    if (!(await Hotel.exists({ slug }))) return slug;
  }
  return `${base}-${crypto.randomBytes(4).toString('hex')}`;
}
async function assertRefs({ category, amenities }) {
  if (category && !(await Category.exists({ _id: category, active: true }))) throw ApiError.badRequest('Unknown category', 'INVALID_CATEGORY');
  if (amenities?.length) {
    const n = await Amenity.countDocuments({ _id: { $in: amenities }, active: true });
    if (n !== new Set(amenities.map(String)).size) throw ApiError.badRequest('Unknown amenity in list', 'INVALID_AMENITY');
  }
}

export const createHotel = asyncHandler(async (req, res) => {
  if (req.user.role === ROLES.VENDOR_STAFF) throw ApiError.forbidden('Staff accounts cannot create properties', 'STAFF_PROPERTY_CREATE_DENIED');
  const b = req.valid.body;
  await assertRefs(b);
  const hotel = await Hotel.create({
    ...b, identityKey: await assertUniqueProperty(b), vendorId: req.vendor._id,
    slug: await uniqueSlug(b.hotelName, b.city), cancellationPolicy: normalizePolicy(b.cancellationPolicy) || normalizePolicy({ type: 'free' }),
    approvalStatus: HOTEL_STATUS.DRAFT, vendorActive: true, isActive: true,
    approvalHistory: [{ status: HOTEL_STATUS.DRAFT, actor: req.user._id }],
  }).catch((error) => {
    if (error?.code === 11000) throw ApiError.conflict('A property with the same name and address is already registered', 'DUPLICATE_PROPERTY');
    throw error;
  });
  created(res, hotel);
});

export const listHotels = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.valid.query);
  const { status, q, hotelId } = req.valid.query;
  if (req.user.role === ROLES.VENDOR_STAFF && hotelId && !vendorOwnsHotel(req, hotelId)) {
    throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
  }
  const filter = {
    vendorId: req.vendor._id,
    deletedAt: null,
    ...(status ? { approvalStatus: status } : {}),
    ...(hotelId ? { _id: hotelId } : {}),
    ...(req.user.role === ROLES.VENDOR_STAFF && !hotelId ? { _id: { $in: req.user.assignedHotels || [] } } : {}),
  };
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ hotelName: rx }, { city: rx }, { state: rx }];
  }
  const [items, total] = await Promise.all([Hotel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('category', 'name').lean(), Hotel.countDocuments(filter)]);
  const counts = await Room.aggregate([{ $match: { hotelId: { $in: items.map((i) => i._id) }, deletedAt: null, active: true } }, { $group: { _id: '$hotelId', roomTypes: { $sum: 1 }, totalRooms: { $sum: '$totalRooms' } } }]);
  const cm = new Map(counts.map((c) => [String(c._id), c]));
  paginated(res, items.map((h) => {
    const count = cm.get(String(h._id)) || {};
    const completion = [
      (h.description || '').length >= 50,
      (h.images || []).length >= 3,
      (count.roomTypes || 0) > 0,
      typeof h.latitude === 'number' && typeof h.longitude === 'number',
    ].filter(Boolean).length;
    return {
      ...h,
      activeRoomTypes: count.roomTypes || 0,
      totalRooms: count.totalRooms || 0,
      completion: { ready: completion, total: 4, percent: Math.round((completion / 4) * 100) },
    };
  }), { page, limit, total });
});

export const getHotel = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  await h.populate('amenities', 'name type group active');
  const rooms = await Room.find({ hotelId: h._id, deletedAt: null }).sort({ createdAt: 1 });
  ok(res, { hotel: h.toJSON(), rooms, approval: { status: h.approvalStatus, rejectionReason: h.rejectionReason, suspensionReason: h.suspensionReason, reviewFlag: h.reviewFlag } });
});

export const updateHotel = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  if (h.approvalStatus === HOTEL_STATUS.SUSPENDED) throw ApiError.forbidden('This property is suspended. Contact support.', 'HOTEL_SUSPENDED');
  const b = req.valid.body;
  assertEditableListing(h);
  await assertRefs(b);
  if (b.hotelName !== undefined || b.address !== undefined || b.city !== undefined || b.state !== undefined || b.postalCode !== undefined) {
    h.identityKey = await assertUniqueProperty({ ...h.toObject(), ...b, address: b.address || h.address }, h._id);
  }
  const { cancellationPolicy, ...rest } = b;
  Object.assign(h, rest);
  if (cancellationPolicy) h.cancellationPolicy = normalizePolicy(cancellationPolicy);
  if (b.hotelName || b.city) h.slug = h.slug; // slug is stable after creation (SEO); renames never break links
  await h.save();
  await audit(req, { action: 'hotel.update', entityType: 'Hotel', entityId: h._id, summary: 'Vendor updated draft property' });
  ok(res, h);
});

export const updateFacilitiesRules = asyncHandler(async (req, res) => {
  const hotel = await ownedHotel(req, req.valid.params.id);
  const body = req.valid.body;
  const settings = { ...(body.policies || {}) };
  const changes = {};

  if (body.amenities !== undefined) {
    const existingIds = new Set(hotel.amenities.map(String));
    await assertRefs({ amenities: body.amenities.filter((id) => !existingIds.has(String(id))) });
    const currentIds = hotel.amenities.map(String).sort();
    const nextIds = [...body.amenities].sort();
    if (JSON.stringify(currentIds) !== JSON.stringify(nextIds)) changes.amenities = body.amenities;
  }
  const oldPolicies = {};
  const newPolicies = {};
  for (const [key, value] of Object.entries(settings)) {
    const previous = key === 'other' ? (hotel.policies?.other || []) : Boolean(hotel.policies?.[key]);
    const equal = Array.isArray(value) && Array.isArray(previous)
      ? JSON.stringify(value) === JSON.stringify(previous)
      : value === previous;
    if (!equal) {
      oldPolicies[key] = previous;
      newPolicies[key] = value;
    }
  }
  if (Object.keys(newPolicies).length) {
    changes.policies = newPolicies;
  }
  if (!Object.keys(changes).length) throw ApiError.badRequest('There are no changes to save', 'NO_CHANGES');

  const status = hotel.approvalStatus;
  if ([HOTEL_STATUS.DRAFT, HOTEL_STATUS.REJECTED].includes(status)) {
    if (changes.amenities) hotel.amenities = changes.amenities;
    for (const [key, value] of Object.entries(newPolicies)) hotel.set(`policies.${key}`, value);
    await hotel.save();
    await audit(req, { action: 'hotel.facilities_rules.update', entityType: 'Hotel', entityId: hotel._id, summary: 'Vendor updated amenities and hotel rules' });
    return ok(res, hotel);
  }
  if (status !== HOTEL_STATUS.APPROVED) {
    throw ApiError.conflict('This property is read-only while it is under review or suspended', 'PROPERTY_LOCKED');
  }

  const oldValue = {
    ...(changes.amenities ? { amenities: hotel.amenities.map(String) } : {}),
    ...(Object.keys(oldPolicies).length ? { policies: oldPolicies } : {}),
  };
  const newValue = {
    ...(changes.amenities ? { amenities: changes.amenities } : {}),
    ...(Object.keys(newPolicies).length ? { policies: newPolicies } : {}),
  };
  const changeRequest = await createVendorChangeRequest(req, hotel, {
    entityType: 'property',
    operation: 'amenities_rules_update',
    changes,
    oldValue,
    newValue,
  });
  return created(res, { status: 'pending', changeRequest });
});

export const requestHotelChange = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  if (h.approvalStatus === HOTEL_STATUS.APPROVED) assertEditableListing(h);
  throw ApiError.conflict('Property change requests are no longer available. Use Request a correction in support.', 'PROPERTY_CHANGE_REQUEST_RETIRED');
});

export const requestHotelImageChange = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  if (h.approvalStatus !== HOTEL_STATUS.APPROVED) {
    assertEditableListing(h);
    throw ApiError.conflict('Use the direct photo upload action for draft or rejected properties', 'INVALID_STATE');
  }
  if (req.user.role === ROLES.VENDOR_STAFF) {
    throw ApiError.forbidden('Only the vendor owner can submit property photo changes for approval', 'STAFF_PROPERTY_CHANGE_DENIED');
  }
  if (h.images.length + req.files.length > 30) throw ApiError.badRequest('A hotel can have at most 30 images', 'TOO_MANY_IMAGES');
  if (h.changeRequests.some((request) => request.status === 'pending')) {
    throw ApiError.conflict('There is already a change request awaiting review', 'CHANGE_REQUEST_PENDING');
  }
  const images = [];
  try {
    for (const file of req.files) {
      const saved = await saveFile({ buffer: file.buffer, mimetype: file.mimetype, originalName: file.originalname, folder: `hotels/${h._id}`, visibility: 'public' });
      images.push({ url: saved.url, publicId: saved.publicId, storage: saved.storage, alt: h.hotelName, category: 'other', isPrimary: false, order: h.images.length + images.length });
    }
  } catch (error) {
    for (const image of images) {
      if (image.publicId) await deleteFile({ storage: image.storage, publicId: image.publicId });
    }
    throw error;
  }
  const changeRequest = await createVendorChangeRequest(req, h, {
    entityType: 'property',
    operation: 'add_photos',
    changes: { images },
    oldValue: { images: [] },
    newValue: { images },
  });
  return created(res, { status: 'pending', changeRequest });
});

export async function createVendorChangeRequest(req, hotel, details) {
  if (req.user.role === ROLES.VENDOR_STAFF) {
    throw ApiError.forbidden('Only the vendor owner can submit changes for admin approval', 'STAFF_PROPERTY_CHANGE_DENIED');
  }
  if (hotel.approvalStatus !== HOTEL_STATUS.APPROVED) {
    throw ApiError.conflict('Change requests are only available for approved properties', 'INVALID_STATE');
  }
  if (hotel.changeRequests.some((request) => request.status === 'pending')) {
    throw ApiError.conflict('There is already a change request awaiting review', 'CHANGE_REQUEST_PENDING');
  }
  const request = hotel.changeRequests.create({
    ...details,
    submittedAt: new Date(),
    submittedBy: req.user._id,
  });
  hotel.changeRequests.push(request);
  await hotel.save();
  await notifyAdmins({
    type: 'hotel_change_requested',
    title: 'Vendor changes awaiting review',
    message: `${hotel.hotelName} submitted ${details.entityType || 'property'} changes for review`,
    data: { hotelId: hotel._id, requestId: request._id, entityType: details.entityType || 'property' },
  });
  await audit(req, {
    action: 'hotel.change_request',
    entityType: 'Hotel',
    entityId: hotel._id,
    summary: 'Vendor submitted changes for approval',
    meta: { entityType: details.entityType, operation: details.operation, roomId: details.roomId },
  });
  return request;
}

export const withdrawChangeRequest = asyncHandler(async (req, res) => {
  if (req.user.role === ROLES.VENDOR_STAFF) {
    throw ApiError.forbidden('Only the vendor owner can withdraw property change requests', 'STAFF_PROPERTY_CHANGE_DENIED');
  }
  const hotel = await ownedHotel(req, req.valid.params.id);
  const request = hotel.changeRequests.id(req.valid.params.requestId);
  if (!request) throw ApiError.notFound('Change request not found', 'CHANGE_REQUEST_NOT_FOUND');
  if (request.status !== 'pending') throw ApiError.conflict('Only pending change requests can be withdrawn', 'INVALID_STATE');
  request.status = 'withdrawn';
  await hotel.save();
  for (const image of request.changes?.images || []) {
    if (image.publicId) await deleteFile({ storage: image.storage, publicId: image.publicId });
  }
  await audit(req, {
    action: 'hotel.change_request.withdraw',
    entityType: 'Hotel',
    entityId: hotel._id,
    summary: 'Vendor withdrew a pending change request',
    meta: { requestId: request._id, entityType: request.entityType, operation: request.operation },
  });
  ok(res, { hotelId: hotel._id, requestId: request._id, status: request.status });
});

export const resubmitPrivacyPolicy = asyncHandler(async (req, res) => {
  throw ApiError.conflict('Hotel-specific Privacy Policy submissions are no longer supported', 'PRIVACY_POLICY_RETIRED');
});

export const setActive = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  assertEditableListing(h);
  h.isActive = req.valid.body.active;
  await h.save();
  ok(res, { id: h._id, isActive: h.isActive });
});

/** "Delete" = deactivate + soft delete. Existing bookings are untouched; the property disappears from search. */
export const deleteHotel = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  assertEditableListing(h);
  h.isActive = false; h.deletedAt = new Date();
  h.identityKey = undefined;
  await h.save();
  await RoomInventory.updateMany({ hotelId: h._id, date: { $gte: todayIST() } }, { $set: { status: 'closed' } });
  await audit(req, { action: 'hotel.delete', entityType: 'Hotel', entityId: h._id, summary: 'Vendor deactivated hotel' });
  ok(res, { deleted: true });
});

export const uploadImages = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  assertEditableListing(h);
  if (h.images.length + req.files.length > 30) throw ApiError.badRequest('A hotel can have at most 30 images', 'TOO_MANY_IMAGES');
  for (const f of req.files) {
    const s = await saveFile({ buffer: f.buffer, mimetype: f.mimetype, originalName: f.originalname, folder: `hotels/${h._id}`, visibility: 'public' });
    h.images.push({ url: s.url, publicId: s.publicId, storage: s.storage, alt: h.hotelName, isPrimary: h.images.length === 0, order: h.images.length });
  }
  await h.save();
  created(res, h.images);
});

export const deleteImage = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  const img = h.images.id(req.valid.params.imageId);
  if (!img) throw ApiError.notFound('Image not found');
  if (h.approvalStatus === HOTEL_STATUS.APPROVED) {
    if (h.images.length <= 3) throw ApiError.conflict('At least 3 photos must remain on a submitted property', 'MINIMUM_PROPERTY_PHOTOS');
    const changeRequest = await createVendorChangeRequest(req, h, {
      entityType: 'property',
      operation: 'remove_photo',
      changes: { removeImageId: String(img._id) },
      oldValue: { images: [img.toObject()] },
      newValue: { images: [] },
    });
    return created(res, { status: 'pending', changeRequest });
  }
  assertEditableListing(h);
  await deleteFile({ storage: img.storage, publicId: img.publicId });
  const wasPrimary = img.isPrimary; img.deleteOne();
  if (wasPrimary && h.images.length) h.images[0].isPrimary = true;
  await h.save();
  ok(res, h.images);
});

export const arrangeImages = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  assertEditableListing(h);
  const { order, primaryImageId, categories, altText } = req.valid.body;
  for (const [id, category] of Object.entries(categories || {})) { const im = h.images.id(id); if (im) im.category = category; }
  for (const [id, alt] of Object.entries(altText || {})) {
    const image = h.images.id(id);
    if (!image) throw ApiError.notFound('Image not found');
    image.alt = alt;
  }
  if (order) order.forEach((id, i) => { const im = h.images.id(id); if (im) im.order = i; });
  if (primaryImageId) { if (!h.images.id(primaryImageId)) throw ApiError.notFound('Image not found'); h.images.forEach((im) => { im.isPrimary = String(im._id) === primaryImageId; }); }
  h.images.sort((a, b) => a.order - b.order);
  await h.save();
  ok(res, h.images);
});

export const submitForApproval = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.id);
  if (![HOTEL_STATUS.DRAFT, HOTEL_STATUS.REJECTED].includes(h.approvalStatus)) throw ApiError.conflict(`A ${h.approvalStatus} property cannot be submitted`, 'INVALID_STATE');
  const missing = [];
  if (!h.description || h.description.length < 50) missing.push('description (min 50 characters)');
  if (h.images.length < 3) missing.push('at least 3 images');
  if (!(await Room.exists({ hotelId: h._id, active: true, deletedAt: null }))) missing.push('at least one active room type');
  if (typeof h.latitude !== 'number' || typeof h.longitude !== 'number') missing.push('map location (latitude/longitude)');
  if (!h.postalCode?.trim()) missing.push('PIN code');
  if (missing.length) throw ApiError.unprocessable('Complete your listing before submitting', 'LISTING_INCOMPLETE', { missing });
  h.approvalStatus = HOTEL_STATUS.PENDING; h.submittedAt = new Date(); h.rejectionReason = undefined;
  h.approvalHistory.push({ status: HOTEL_STATUS.PENDING, actor: req.user._id });
  await h.save();
  await notifyAdmins({ type: 'hotel_submitted', title: 'Hotel awaiting approval', message: `${h.hotelName} (${h.city}) was submitted for approval`, data: { hotelId: h._id } });
  await audit(req, { action: 'hotel.submit', entityType: 'Hotel', entityId: h._id, summary: 'Submitted for approval' });
  ok(res, { id: h._id, approvalStatus: h.approvalStatus });
});

// ---------------------------- rooms ----------------------------
export const createRoom = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.hotelId);
  const b = req.valid.body;
  const settings = await getSettings();
  assertMinimumRoomPrice(b.basePrice, settings);
  assertCompareAtPrice(b.compareAtPrice, b.basePrice);
  await assertRefs({ amenities: b.amenities });
  const { cancellationPolicy, ...rest } = b;
  if (h.approvalStatus === HOTEL_STATUS.APPROVED) {
    const newValue = { ...rest, ...(cancellationPolicy ? { cancellationPolicy: normalizePolicy(cancellationPolicy) } : {}) };
    const request = await createVendorChangeRequest(req, h, {
      entityType: 'room',
      operation: 'create',
      newValue,
      changes: newValue,
    });
    return created(res, { status: 'pending', changeRequest: request });
  }
  assertEditableListing(h);
  const room = await Room.create({ ...rest, hotelId: h._id, vendorId: req.vendor._id, ...(cancellationPolicy ? { cancellationPolicy: normalizePolicy(cancellationPolicy) } : {}) });
  await ensureInventory(room);
  await refreshStartingPrice(h._id);
  created(res, room);
});

export const listRooms = asyncHandler(async (req, res) => {
  const h = await ownedHotel(req, req.valid.params.hotelId);
  ok(res, await Room.find({ hotelId: h._id, deletedAt: null }).sort({ createdAt: 1 }));
});
export const getRoom = asyncHandler(async (req, res) => ok(res, await ownedRoom(req, req.valid.params.id)));

export const updateRoom = asyncHandler(async (req, res) => {
  const room = await ownedRoom(req, req.valid.params.id);
  const { syncInventory, cancellationPolicy, ...b } = req.valid.body;
  const hotel = await ownedHotel(req, room.hotelId);
  const settings = await getSettings();
  const draftEditable = [HOTEL_STATUS.DRAFT, HOTEL_STATUS.REJECTED].includes(hotel.approvalStatus);
  const approved = hotel.approvalStatus === HOTEL_STATUS.APPROVED;
  if (!draftEditable && !approved) throw ApiError.conflict('This property is not editable while it is under review or suspended', 'PROPERTY_LOCKED');
  const requestedBasePrice = b.basePrice ?? room.basePrice;
  const requestedCompareAtPrice = b.compareAtPrice ?? room.compareAtPrice;
  if (b.basePrice !== undefined) assertMinimumRoomPrice(b.basePrice, settings);
  assertCompareAtPrice(requestedCompareAtPrice, requestedBasePrice);
  const approvalFields = [
    ...Object.keys(b).filter((key) => !DAILY_ROOM_FIELDS.has(key)),
    ...(cancellationPolicy !== undefined ? ['cancellationPolicy'] : []),
  ];
  if (approved && approvalFields.length) {
    if (Object.keys(b).some((key) => DAILY_ROOM_FIELDS.has(key))) {
      throw ApiError.badRequest('Submit room detail changes separately from live rate and capacity updates', 'MIXED_ROOM_UPDATE');
    }
    await assertRefs({ amenities: b.amenities });
    const oldValue = Object.fromEntries(approvalFields.map((key) => [key, room[key]?.toObject?.() || room[key]]));
    const newValue = { ...b, ...(cancellationPolicy ? { cancellationPolicy: normalizePolicy(cancellationPolicy) } : {}) };
    const request = await createVendorChangeRequest(req, hotel, {
      entityType: 'room',
      operation: 'update',
      roomId: room._id,
      changes: newValue,
      oldValue,
      newValue,
    });
    return created(res, { status: 'pending', room, changeRequest: request });
  }

  const requestedRates = {};
  if (approved && b.basePrice !== undefined && exceedsPriceChangeLimit(room.basePrice, b.basePrice, settings)) {
    requestedRates.basePrice = b.basePrice;
  }
  if (approved && b.extraGuestPrice !== undefined && exceedsPriceChangeLimit(room.extraGuestPrice || 0, b.extraGuestPrice, settings)) {
    requestedRates.extraGuestPrice = b.extraGuestPrice;
  }
  const syncDates = syncInventory
    ? eachDay(todayIST(), addDays(todayIST(), settings.inventoryHorizonDays))
    : [];
  let currentRows = [];
  if (syncDates.length && (b.basePrice !== undefined || b.extraGuestPrice !== undefined || b.totalRooms !== undefined)) {
      await ensureInventory(room, { from: syncDates[0], to: syncDates.at(-1) });
  }
  if (approved && syncDates.length && (b.basePrice !== undefined || b.extraGuestPrice !== undefined)) {
      currentRows = await RoomInventory.find({ roomId: room._id, date: { $in: syncDates } })
        .select('date price extraGuestPrice')
        .lean();
      for (const row of currentRows) {
        if (b.basePrice !== undefined && exceedsPriceChangeLimit(row.price, b.basePrice, settings)) requestedRates.basePrice = b.basePrice;
        if (b.extraGuestPrice !== undefined && exceedsPriceChangeLimit(row.extraGuestPrice || 0, b.extraGuestPrice, settings)) {
          requestedRates.extraGuestPrice = b.extraGuestPrice;
        }
      }
  }
  if (approved && Object.keys(requestedRates).length && hotel.changeRequests.some((request) => request.status === 'pending')) {
    throw ApiError.conflict('There is already a change request awaiting review', 'CHANGE_REQUEST_PENDING');
  }
  const directChanges = { ...b };
  for (const key of Object.keys(requestedRates)) delete directChanges[key];
  const syncPatch = {
    ...(directChanges.totalRooms !== undefined && { totalRooms: directChanges.totalRooms }),
    ...(directChanges.basePrice !== undefined && { price: directChanges.basePrice }),
    ...(directChanges.extraGuestPrice !== undefined && { extraGuestPrice: directChanges.extraGuestPrice }),
  };
  const shouldSyncInventory = syncInventory && Object.keys(syncPatch).length > 0;
  await assertRefs({ amenities: b.amenities });
  Object.assign(room, directChanges);
  if (cancellationPolicy) room.cancellationPolicy = normalizePolicy(cancellationPolicy);
  if (Object.keys(directChanges).length || cancellationPolicy) await room.save();
  let sync;
  if (shouldSyncInventory) {
    sync = await updateDates(room, syncDates, syncPatch);
  }
  let changeRequest;
  if (approved && Object.keys(requestedRates).length) {
    const oldValue = Object.fromEntries(Object.keys(requestedRates).map((key) => [key, room[key]]));
    const oldInventoryRates = currentRows.map((row) => ({ date: row.date.toISOString().slice(0, 10), price: row.price, extraGuestPrice: row.extraGuestPrice }));
    if (oldInventoryRates.length) oldValue.inventoryRates = oldInventoryRates;
    const newValue = {
      ...requestedRates,
      ...(syncInventory ? {
        syncInventory: true,
        inventoryRates: oldInventoryRates.map((row) => ({
          ...row,
          ...(requestedRates.basePrice !== undefined ? { price: requestedRates.basePrice } : {}),
          ...(requestedRates.extraGuestPrice !== undefined ? { extraGuestPrice: requestedRates.extraGuestPrice } : {}),
        })),
      } : {}),
    };
    changeRequest = await createVendorChangeRequest(req, hotel, {
      entityType: syncInventory ? 'inventory' : 'room',
      operation: syncInventory ? 'rate_update' : 'update',
      roomId: room._id,
      changes: syncInventory
        ? {
          dates: syncDates.map((date) => date.toISOString().slice(0, 10)),
          patch: Object.fromEntries(Object.entries(requestedRates).map(([key, value]) => [key === 'basePrice' ? 'price' : key, value])),
          roomRates: requestedRates,
        }
        : requestedRates,
      oldValue,
      newValue,
    });
  }
  await refreshStartingPrice(room.hotelId);
  if (changeRequest) return created(res, { status: 'pending', room, changeRequest, inventorySync: sync && { updated: sync.updated, rejectedCount: sync.rejected.length } });
  ok(res, { room, inventorySync: sync && { updated: sync.updated, rejectedCount: sync.rejected.length } });
});

export const deleteRoom = asyncHandler(async (req, res) => {
  const room = await ownedRoom(req, req.valid.params.id);
  const hotel = await ownedHotel(req, room.hotelId);
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED) {
    const request = await createVendorChangeRequest(req, hotel, {
      entityType: 'room',
      operation: 'remove',
      roomId: room._id,
      oldValue: room.toObject(),
      newValue: null,
      changes: {},
    });
    return created(res, { status: 'pending', changeRequest: request });
  }
  assertEditableListing(hotel);
  room.active = false; room.deletedAt = new Date(); await room.save();
  await RoomInventory.updateMany({ roomId: room._id, date: { $gte: todayIST() } }, { $set: { status: 'closed' } }); // stop-sell; existing bookings untouched
  await refreshStartingPrice(room.hotelId);
  ok(res, { deleted: true });
});

export const uploadRoomImages = asyncHandler(async (req, res) => {
  const room = await ownedRoom(req, req.valid.params.id);
  const hotel = await ownedHotel(req, room.hotelId);
  if (room.images.length + req.files.length > 15) throw ApiError.badRequest('A room can have at most 15 images', 'TOO_MANY_IMAGES');
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED && req.user.role === ROLES.VENDOR_STAFF) {
    throw ApiError.forbidden('Only the vendor owner can request room photo changes', 'STAFF_PROPERTY_CHANGE_DENIED');
  }
  if (hotel.approvalStatus !== HOTEL_STATUS.APPROVED) assertEditableListing(hotel);
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED && hotel.changeRequests.some((request) => request.status === 'pending')) {
    throw ApiError.conflict('There is already a change request awaiting review', 'CHANGE_REQUEST_PENDING');
  }
  const images = [];
  for (const f of req.files) {
    const s = await saveFile({ buffer: f.buffer, mimetype: f.mimetype, originalName: f.originalname, folder: `rooms/${room._id}`, visibility: 'public' });
    images.push({ url: s.url, publicId: s.publicId, storage: s.storage, alt: room.roomName, order: room.images.length + images.length });
  }
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED) {
    const request = await createVendorChangeRequest(req, hotel, {
      entityType: 'room',
      operation: 'add_photos',
      roomId: room._id,
      changes: { images },
      oldValue: room.toObject().images,
      newValue: [...room.toObject().images, ...images],
    });
    return created(res, { status: 'pending', changeRequest: request });
  }
  images.forEach((image) => room.images.push(image));
  await room.save();
  created(res, room.images);
});
export const deleteRoomImage = asyncHandler(async (req, res) => {
  const room = await ownedRoom(req, req.valid.params.id);
  const hotel = await ownedHotel(req, room.hotelId);
  const img = room.images.id(req.valid.params.imageId);
  if (!img) throw ApiError.notFound('Image not found');
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED) {
    const oldValue = room.images.map((image) => image.toObject());
    const newValue = oldValue.filter((image) => String(image._id) !== String(img._id));
    const request = await createVendorChangeRequest(req, hotel, {
      entityType: 'room',
      operation: 'remove_photo',
      roomId: room._id,
      changes: { imageId: String(img._id) },
      oldValue,
      newValue,
    });
    return created(res, { status: 'pending', changeRequest: request });
  }
  assertEditableListing(hotel);
  await deleteFile({ storage: img.storage, publicId: img.publicId });
  img.deleteOne(); await room.save();
  ok(res, room.images);
});