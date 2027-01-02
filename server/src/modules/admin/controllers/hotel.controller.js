import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { Hotel, Vendor, Room, RoomInventory, Category, Amenity } from '../../../models/index.js';
import { escapeRegex } from '../../../utils/slug.js';
import { normalizePolicy } from '../../../utils/policy.js';
import { assertUniqueProperty } from '../../hotels/services/propertyIdentity.js';
import { notify } from '../../notifications/services/notification.service.js';
import { audit } from '../../audit/services/audit.service.js';
import { decisionEmail } from '../../../templates/email.js';
import { deleteFile, saveFile } from '../../../services/storageService.js';
import { HOTEL_STATUS, VENDOR_STATUS } from '../../../constants/index.js';
import { ensureInventory, updateDates } from '../../inventory/services/inventory.service.js';
import { refreshStartingPrice } from '../../hotels/services/hotel.service.js';
import { getSettings } from '../../../services/settingsService.js';
import { parseDateOnly } from '../../../utils/dates.js';
import { assertCompareAtPrice, assertMinimumRoomPrice } from '../../../utils/rateRules.js';

export const list = asyncHandler(async (req, res) => {
  const { page, limit, q, status, city, vendorId, featured, reviewFlag } = req.valid.query;
  const filter = { deletedAt: null, ...(status && { approvalStatus: status }), ...(city && { cityKey: city.toLowerCase() }), ...(vendorId && { vendorId }), ...(featured !== undefined && { featured }), ...(reviewFlag !== undefined && { reviewFlag }) };
  if (q) filter.hotelName = { $regex: escapeRegex(q), $options: 'i' };
  const [items, total] = await Promise.all([
    Hotel.find(filter).sort({ submittedAt: -1, createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('vendorId', 'businessName approvalStatus').populate('category', 'name').select('-images.publicId').lean(),
    Hotel.countDocuments(filter),
  ]);
  paginated(res, items, { page, limit, total });
});

export const detail = asyncHandler(async (req, res) => {
  const h = await Hotel.findById(req.valid.params.id).populate('vendorId', 'businessName ownerName businessEmail businessMobile approvalStatus').populate('category amenities', 'name');
  if (!h) throw ApiError.notFound('Hotel not found');
  ok(res, { hotel: h, rooms: await Room.find({ hotelId: h._id, deletedAt: null }) });
});

async function transition(req, res, { to, allowedFrom, action, apply, message }) {
  const h = await Hotel.findById(req.valid.params.id);
  if (!h || h.deletedAt) throw ApiError.notFound('Hotel not found');
  if (!allowedFrom.includes(h.approvalStatus)) throw ApiError.conflict(`Cannot ${action} a hotel that is ${h.approvalStatus}`, 'INVALID_STATE');
  const vendor = await Vendor.findById(h.vendorId);
  if (to === HOTEL_STATUS.APPROVED && vendor.approvalStatus !== VENDOR_STATUS.APPROVED) throw ApiError.unprocessable('The vendor must be approved before its hotels can go live', 'VENDOR_NOT_APPROVED');
  const before = h.approvalStatus;
  h.approvalStatus = to; apply?.(h, req.valid.body || {});
  h.approvalHistory.push({ status: to, actor: req.user._id, reason: req.valid.body?.reason });
  await h.save();
  await audit(req, { action: `hotel.${action}`, entityType: 'Hotel', entityId: h._id, before: { approvalStatus: before }, after: { approvalStatus: to }, summary: req.valid.body?.reason });
  const msg = message(h, req.valid.body || {});
  await notify(vendor.userId, { type: `hotel_${action}`, title: `${h.hotelName}: ${to}`, message: msg, data: { hotelId: h._id }, email: (u) => decisionEmail({ name: u.name, subject: `${h.hotelName} - ${to}`, message: msg }) });
  ok(res, { id: h._id, approvalStatus: h.approvalStatus });
}
export const approve = asyncHandler(async (req, res) => transition(req, res, {
  to: HOTEL_STATUS.APPROVED, allowedFrom: [HOTEL_STATUS.PENDING], action: 'approve',
  apply: (h) => { h.approvedAt = new Date(); h.approvedBy = req.user._id; h.rejectionReason = undefined; h.reviewFlag = false; h.vendorActive = true; }, message: (h) => `${h.hotelName} is now live on HotelUpWala.`,
}));
export const reject = asyncHandler(async (req, res) => transition(req, res, {
  to: HOTEL_STATUS.REJECTED, allowedFrom: [HOTEL_STATUS.PENDING], action: 'reject', apply: (h, b) => { h.rejectionReason = b.reason; }, message: (h, b) => `${h.hotelName} was not approved: ${b.reason}`,
}));
export const suspend = asyncHandler(async (req, res) => transition(req, res, {
  to: HOTEL_STATUS.SUSPENDED, allowedFrom: [HOTEL_STATUS.APPROVED], action: 'suspend', apply: (h, b) => { h.suspensionReason = b.reason; }, message: (h, b) => `${h.hotelName} was suspended: ${b.reason}`,
}));
export const reactivate = asyncHandler(async (req, res) => transition(req, res, {
  to: HOTEL_STATUS.APPROVED, allowedFrom: [HOTEL_STATUS.SUSPENDED], action: 'reactivate', apply: (h) => { h.suspensionReason = undefined; }, message: (h) => `${h.hotelName} is live again.`,
}));
export const feature = asyncHandler(async (req, res) => {
  const h = await Hotel.findById(req.valid.params.id);
  if (!h) throw ApiError.notFound('Hotel not found');
  if (req.valid.body.featured) {
    const eligible = h.approvalStatus === HOTEL_STATUS.APPROVED
      && h.isActive
      && h.vendorActive
      && h.publiclyVisible !== false
      && !h.deletedAt;
    if (!eligible) throw ApiError.conflict('Only approved, active, publicly visible properties can be featured', 'HOTEL_NOT_FEATUREABLE');
  }
  const before = { featured: h.featured, featuredOrder: h.featuredOrder };
  h.featured = req.valid.body.featured;
  if (h.featured && req.valid.body.order !== undefined) h.featuredOrder = req.valid.body.order;
  await h.save();
  await audit(req, { action: h.featured ? 'hotel.feature' : 'hotel.unfeature', entityType: 'Hotel', entityId: h._id, before, after: { featured: h.featured, featuredOrder: h.featuredOrder } });
  ok(res, { id: h._id, featured: h.featured, featuredOrder: h.featuredOrder });
});
export const setPublicVisibility = asyncHandler(async (req, res) => {
  const h = await Hotel.findById(req.valid.params.id);
  if (!h || h.deletedAt) throw ApiError.notFound('Hotel not found');
  const { visible } = req.valid.body;
  if (visible && (
    h.approvalStatus !== HOTEL_STATUS.APPROVED
    || !h.isActive
    || !h.vendorActive
  )) {
    throw ApiError.conflict('Only approved, active properties from active vendors can be made public', 'HOTEL_NOT_PUBLICABLE');
  }
  const before = h.publiclyVisible !== false;
  h.publiclyVisible = visible;
  if (!visible) h.featured = false;
  await h.save();
  await audit(req, {
    action: visible ? 'hotel.publish' : 'hotel.hide',
    entityType: 'Hotel',
    entityId: h._id,
    before: { publiclyVisible: before },
    after: { publiclyVisible: visible },
  });
  ok(res, { id: h._id, publiclyVisible: h.publiclyVisible, featured: h.featured });
});
export const clearReviewFlag = asyncHandler(async (req, res) => {
  const h = await Hotel.findByIdAndUpdate(req.valid.params.id, { $set: { reviewFlag: false } }, { returnDocument: 'after' });
  if (!h) throw ApiError.notFound('Hotel not found');
  await audit(req, { action: 'hotel.review_flag.clear', entityType: 'Hotel', entityId: h._id });
  ok(res, { id: h._id, reviewFlag: false });
});

export const updateHotel = asyncHandler(async (req, res) => {
  const h = await Hotel.findById(req.valid.params.id);
  if (!h || h.deletedAt) throw ApiError.notFound('Hotel not found');
  const changes = req.valid.body;
  const current = h.toObject();
  const address = { ...(current.address || {}), ...(changes.address || {}) };
  if (changes.hotelName !== undefined || changes.address !== undefined || changes.city !== undefined || changes.state !== undefined || changes.postalCode !== undefined) {
    h.identityKey = await assertUniqueProperty({ ...current, ...changes, address }, h._id);
  }
  const before = Object.fromEntries(Object.keys(changes).map((key) => [key, current[key]]));
  for (const [key, value] of Object.entries(changes)) {
    if (['address', 'contact', 'policies'].includes(key)) {
      for (const [nestedKey, nestedValue] of Object.entries(value || {})) h.set(`${key}.${nestedKey}`, nestedValue);
    } else if (key === 'cancellationPolicy') {
      h.cancellationPolicy = normalizePolicy(value);
    } else {
      h.set(key, value);
    }
  }
  await h.save();
  const after = h.toObject();
  await audit(req, {
    action: 'hotel.admin_update',
    entityType: 'Hotel',
    entityId: h._id,
    before,
    after: Object.fromEntries(Object.keys(changes).map((key) => [key, after[key]])),
    summary: Object.keys(changes).join(', '),
  });
  ok(res, h);
});

export const uploadHotelImages = asyncHandler(async (req, res) => {
  const hotel = await Hotel.findById(req.valid.params.id);
  if (!hotel || hotel.deletedAt) throw ApiError.notFound('Hotel not found');
  if (hotel.images.length + req.files.length > 30) throw ApiError.badRequest('A hotel can have at most 30 images', 'TOO_MANY_IMAGES');
  const before = hotel.images.map((image) => image.toObject());
  const savedImages = [];
  try {
    for (const file of req.files) {
      const saved = await saveFile({ buffer: file.buffer, mimetype: file.mimetype, originalName: file.originalname, folder: `hotels/${hotel._id}/admin`, visibility: 'public' });
      savedImages.push({ url: saved.url, publicId: saved.publicId, storage: saved.storage, alt: hotel.hotelName });
    }
    savedImages.forEach((image, index) => {
      image.isPrimary = hotel.images.length === 0 && index === 0;
      image.order = hotel.images.length + index;
      hotel.images.push(image);
    });
    await hotel.save();
  } catch (error) {
    await Promise.all(savedImages.filter((image) => image.publicId).map((image) => deleteFile({ storage: image.storage, publicId: image.publicId })));
    throw error;
  }
  await audit(req, {
    action: 'hotel.admin_images_add',
    entityType: 'Hotel',
    entityId: hotel._id,
    before: { images: before },
    after: { images: hotel.images.map((image) => image.toObject()) },
    summary: `Added ${savedImages.length} property photo(s)`,
  });
  ok(res, hotel.images);
});

export const deleteHotelImage = asyncHandler(async (req, res) => {
  const hotel = await Hotel.findById(req.valid.params.id);
  if (!hotel || hotel.deletedAt) throw ApiError.notFound('Hotel not found');
  const image = hotel.images.id(req.valid.params.imageId);
  if (!image) throw ApiError.notFound('Property photo not found', 'HOTEL_IMAGE_NOT_FOUND');
  if (hotel.approvalStatus !== 'draft' && hotel.approvalStatus !== 'rejected' && hotel.images.length <= 3) {
    throw ApiError.conflict('At least 3 photos must remain on a submitted property', 'MINIMUM_PROPERTY_PHOTOS');
  }
  const before = hotel.images.map((entry) => entry.toObject());
  const removed = { storage: image.storage, publicId: image.publicId };
  const wasPrimary = image.isPrimary;
  image.deleteOne();
  hotel.images.forEach((entry, index) => { entry.order = index; });
  if (wasPrimary && hotel.images.length) hotel.images[0].isPrimary = true;
  await hotel.save();
  await audit(req, {
    action: 'hotel.admin_image_remove',
    entityType: 'Hotel',
    entityId: hotel._id,
    before: { images: before },
    after: { images: hotel.images.map((entry) => entry.toObject()) },
  });
  if (removed.publicId) await deleteFile(removed);
  ok(res, hotel.images);
});

export const arrangeHotelImages = asyncHandler(async (req, res) => {
  const hotel = await Hotel.findById(req.valid.params.id);
  if (!hotel || hotel.deletedAt) throw ApiError.notFound('Hotel not found');
  const { order, primaryImageId, categories, altText } = req.valid.body;
  const before = hotel.images.map((image) => image.toObject());
  const imageIds = new Set(hotel.images.map((image) => String(image._id)));
  if (primaryImageId && !imageIds.has(String(primaryImageId))) throw ApiError.notFound('Property photo not found', 'HOTEL_IMAGE_NOT_FOUND');
  for (const id of [...(order || []), ...Object.keys(categories || {}), ...Object.keys(altText || {})]) {
    if (!imageIds.has(String(id))) throw ApiError.notFound('Property photo not found', 'HOTEL_IMAGE_NOT_FOUND');
  }
  for (const [id, category] of Object.entries(categories || {})) hotel.images.id(id).category = category;
  for (const [id, alt] of Object.entries(altText || {})) hotel.images.id(id).alt = alt;
  if (order) order.forEach((id, index) => { hotel.images.id(id).order = index; });
  if (primaryImageId) hotel.images.forEach((image) => { image.isPrimary = String(image._id) === String(primaryImageId); });
  hotel.images.sort((first, second) => first.order - second.order);
  await hotel.save();
  await audit(req, {
    action: 'hotel.admin_images_update',
    entityType: 'Hotel',
    entityId: hotel._id,
    before: { images: before },
    after: { images: hotel.images.map((image) => image.toObject()) },
  });
  ok(res, hotel.images);
});

export const listChangeRequests = asyncHandler(async (_req, res) => {
  const hotels = await Hotel.find({
    deletedAt: null,
    'changeRequests.status': 'pending',
  }).populate('vendorId', 'businessName').sort({ updatedAt: -1 }).lean();
  const items = [];
  for (const hotel of hotels) {
    for (const request of hotel.changeRequests || []) {
      if (request.status === 'pending') {
        const room = request.roomId ? await Room.findById(request.roomId).select('roomName images').lean() : null;
        const oldAmenities = new Set((request.oldValue?.amenities || []).map(String));
        const newAmenities = new Set((request.newValue?.amenities || []).map(String));
        const addedIds = [...newAmenities].filter((id) => !oldAmenities.has(id));
        const removedIds = [...oldAmenities].filter((id) => !newAmenities.has(id));
        const changedAmenityIds = [...addedIds, ...removedIds];
        const changedAmenities = changedAmenityIds.length
          ? await Amenity.find({ _id: { $in: changedAmenityIds } }).select('name').lean()
          : [];
        const amenityNames = new Map(changedAmenities.map((amenity) => [String(amenity._id), amenity.name]));
        items.push({
          type: request.entityType === 'room' ? 'room_change' : request.entityType === 'inventory' ? 'inventory_change' : 'property_change',
          hotel: { id: hotel._id, hotelName: hotel.hotelName, city: hotel.city, vendorName: hotel.vendorId?.businessName },
          room: room ? { id: room._id, roomName: room.roomName } : undefined,
          request,
          amenityDiff: changedAmenityIds.length ? {
            added: addedIds.map((id) => ({ id, name: amenityNames.get(id) || 'Unavailable amenity' })),
            removed: removedIds.map((id) => ({ id, name: amenityNames.get(id) || 'Unavailable amenity' })),
          } : undefined,
        });
      }
    }
  }
  ok(res, items);
});

async function validateAdminRefs(changes) {
  if (changes.category && !(await Category.exists({ _id: changes.category, active: true }))) {
    throw ApiError.badRequest('Unknown category', 'INVALID_CATEGORY');
  }
  if (changes.amenities?.length) {
    const count = await Amenity.countDocuments({ _id: { $in: changes.amenities }, active: true });
    if (count !== new Set(changes.amenities.map(String)).size) throw ApiError.badRequest('Unknown amenity in list', 'INVALID_AMENITY');
  }
}

export const approvePrivacyPolicy = asyncHandler(async () => {
  throw ApiError.conflict('Hotel-specific Privacy Policy reviews are no longer supported', 'PRIVACY_POLICY_RETIRED');
});

export const rejectPrivacyPolicy = approvePrivacyPolicy;

export const decideChangeRequest = asyncHandler(async (req, res) => {
  const h = await Hotel.findById(req.valid.params.id);
  if (!h || h.deletedAt) throw ApiError.notFound('Hotel not found');
  const request = h.changeRequests.id(req.valid.params.requestId);
  if (!request) throw ApiError.notFound('Property change request not found');
  if (request.status !== 'pending') throw ApiError.conflict('This change request has already been reviewed', 'INVALID_STATE');
  if (request.privacyPolicyVersion) throw ApiError.conflict('Hotel-specific Privacy Policy reviews are no longer supported', 'PRIVACY_POLICY_RETIRED');
  const accepted = req.valid.params.decision === 'approve';
  const reason = req.valid.body?.reason;
  if (!accepted && !reason) throw ApiError.badRequest('A reason is required when rejecting changes', 'REASON_REQUIRED');
  if (accepted) {
    const changes = { ...(request.changes || {}) };
    if (request.entityType === 'room') {
      const settings = await getSettings();
      if (request.operation === 'create') {
        const roomData = { ...changes };
        const { cancellationPolicy, ...fields } = roomData;
        await validateAdminRefs(fields);
        assertMinimumRoomPrice(fields.basePrice, settings);
        assertCompareAtPrice(fields.compareAtPrice, fields.basePrice);
        const room = await Room.create({
          ...fields,
          hotelId: h._id,
          vendorId: h.vendorId,
          ...(cancellationPolicy ? { cancellationPolicy: normalizePolicy(cancellationPolicy) } : {}),
        });
        await ensureInventory(room);
      } else {
        const room = await Room.findOne({ _id: request.roomId, hotelId: h._id, deletedAt: null });
        if (!room) throw ApiError.notFound('Room type not found', 'ROOM_NOT_FOUND');
        if (request.operation === 'update') {
          const { cancellationPolicy, ...fields } = changes;
          await validateAdminRefs(fields);
          if (fields.basePrice !== undefined) assertMinimumRoomPrice(fields.basePrice, settings);
          assertCompareAtPrice(fields.compareAtPrice ?? room.compareAtPrice, fields.basePrice ?? room.basePrice);
          Object.assign(room, fields);
          if (cancellationPolicy) room.cancellationPolicy = normalizePolicy(cancellationPolicy);
          await room.save();
        } else if (request.operation === 'add_photos') {
          for (const image of changes.images || []) {
            image.order = room.images.length;
            room.images.push(image);
          }
          await room.save();
        } else if (request.operation === 'remove_photo') {
          const image = room.images.id(changes.imageId);
          if (!image) throw ApiError.notFound('Room photo not found', 'ROOM_IMAGE_NOT_FOUND');
          await deleteFile({ storage: image.storage, publicId: image.publicId });
          image.deleteOne();
          room.images.forEach((entry, index) => { entry.order = index; });
          await room.save();
        } else if (request.operation === 'remove') {
          room.active = false;
          room.deletedAt = new Date();
          await room.save();
          await RoomInventory.updateMany({ roomId: room._id, date: { $gte: new Date() } }, { $set: { status: 'closed' } });
        } else {
          throw ApiError.badRequest('Unsupported room change request operation', 'INVALID_CHANGE_OPERATION');
        }
      }
      await refreshStartingPrice(h._id);
    } else if (request.entityType === 'inventory') {
      const room = await Room.findOne({ _id: request.roomId, hotelId: h._id, deletedAt: null });
      if (!room) throw ApiError.notFound('Room type not found', 'ROOM_NOT_FOUND');
      const settings = await getSettings();
      const dates = (changes.dates || []).map(parseDateOnly);
      if (changes.patch?.price !== undefined) assertMinimumRoomPrice(changes.patch.price, settings);
      await updateDates(room, dates, changes.patch || {});
      if (changes.roomRates) {
        if (changes.roomRates.basePrice !== undefined) assertMinimumRoomPrice(changes.roomRates.basePrice, settings);
        assertCompareAtPrice(changes.roomRates.compareAtPrice ?? room.compareAtPrice, changes.roomRates.basePrice ?? room.basePrice);
        Object.assign(room, changes.roomRates);
        await room.save();
        await refreshStartingPrice(h._id);
      }
    } else {
      if (request.operation === 'amenities_rules_update') {
        if (changes.amenities) {
          const existingIds = new Set(h.amenities.map(String));
          await validateAdminRefs({ amenities: changes.amenities.filter((id) => !existingIds.has(String(id))) });
        }
      } else {
        await validateAdminRefs(changes);
      }
      if (changes.hotelName !== undefined || changes.address !== undefined || changes.city !== undefined || changes.state !== undefined || changes.postalCode !== undefined) {
        h.identityKey = await assertUniqueProperty({ ...h.toObject(), ...changes, address: changes.address || h.address }, h._id);
      }
      const requestedImages = changes.images;
      const removeImageId = changes.removeImageId;
      const photoChanges = changes.arrangePhotos;
      delete changes.images;
      delete changes.removeImageId;
      delete changes.arrangePhotos;
      if (request.operation === 'amenities_rules_update') {
        if (Array.isArray(changes.amenities)) h.amenities = changes.amenities;
        const policies = changes.policies || {};
        for (const key of ['idRequired', 'petsAllowed', 'smokingAllowed', 'other']) {
          if (Object.prototype.hasOwnProperty.call(policies, key)) h.set(`policies.${key}`, policies[key]);
        }
      } else {
        Object.assign(h, changes);
      }
      if (requestedImages?.length) {
        if (h.images.length + requestedImages.length > 30) throw ApiError.badRequest('A hotel can have at most 30 images', 'TOO_MANY_IMAGES');
        requestedImages.forEach((image, index) => {
          image.isPrimary = h.images.length === 0 && index === 0;
          image.order = h.images.length + index;
          h.images.push(image);
        });
      }
      if (removeImageId) {
        const image = h.images.id(removeImageId);
        if (!image) throw ApiError.notFound('Property photo not found', 'HOTEL_IMAGE_NOT_FOUND');
        if (h.approvalStatus !== 'draft' && h.approvalStatus !== 'rejected' && h.images.length <= 3) {
          throw ApiError.conflict('At least 3 photos must remain on a submitted property', 'MINIMUM_PROPERTY_PHOTOS');
        }
        await deleteFile({ storage: image.storage, publicId: image.publicId });
        const wasPrimary = image.isPrimary;
        image.deleteOne();
        if (wasPrimary && h.images.length) h.images[0].isPrimary = true;
      }
      if (photoChanges) {
        const { order, primaryImageId, categories } = photoChanges;
        for (const [id, category] of Object.entries(categories || {})) {
          const image = h.images.id(id);
          if (!image) throw ApiError.notFound('Property photo not found', 'HOTEL_IMAGE_NOT_FOUND');
          image.category = category;
        }
        if (order) order.forEach((id, index) => { const image = h.images.id(id); if (image) image.order = index; });
        if (primaryImageId) {
          if (!h.images.id(primaryImageId)) throw ApiError.notFound('Property photo not found', 'HOTEL_IMAGE_NOT_FOUND');
          h.images.forEach((image) => { image.isPrimary = String(image._id) === primaryImageId; });
        }
        h.images.sort((a, b) => a.order - b.order);
      }
      if (changes.cancellationPolicy) h.cancellationPolicy = normalizePolicy(changes.cancellationPolicy);
    }
  }
  request.status = accepted ? 'approved' : 'rejected';
  request.reviewedAt = new Date();
  request.reviewedBy = req.user._id;
  request.rejectionReason = accepted ? undefined : reason;
  await h.save();
  if (!accepted) {
    for (const image of request.changes?.images || []) {
      if (image.publicId) await deleteFile({ storage: image.storage, publicId: image.publicId });
    }
  }
  const action = accepted ? 'approve' : 'reject';
  await audit(req, { action: `hotel.change_request.${action}`, entityType: 'Hotel', entityId: h._id, after: { requestId: request._id, status: request.status, reason: request.rejectionReason } });
  const vendor = await Vendor.findById(h.vendorId);
  if (vendor?.userId) {
    await notify(vendor.userId, {
      type: `hotel_change_${action}`, title: `${h.hotelName}: changes ${request.status}`,
      message: accepted ? 'Your requested property changes were approved.' : `Your requested property changes were rejected: ${request.rejectionReason}`,
      data: { hotelId: h._id },
    });
  }
  ok(res, { hotelId: h._id, requestId: request._id, status: request.status });
});
