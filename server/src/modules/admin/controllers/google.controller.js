import env from '../../../config/env.js';
import ApiError from '../../../utils/ApiError.js';
import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, paginated } from '../../../utils/response.js';
import { addDays, todayIST, toISODate } from '../../../utils/dates.js';
import { GooglePropertyMapping, GoogleSyncLog } from '../../../models/index.js';
import { audit } from '../../audit/services/audit.service.js';
import * as g from '../services/googleHotels.service.js';

const statusPayload = (s) => ({
  status: g.deriveStatus(s), connectorImplemented: g.CONNECTOR_IMPLEMENTED,
  enabled: s.enabled, hotelCenterAccountId: s.hotelCenterAccountId || '', partnerApproval: s.partnerApproval,
  approvalReference: s.approvalReference || '', partnerKeyConfigured: Boolean(env.GOOGLE_HOTELS_PARTNER_KEY),
});

export const overview = asyncHandler(async (_req, res) => {
  const [settings, list, mapped, failed, lastRun] = await Promise.all([
    g.loadSettings(), g.evaluateHotels(), GooglePropertyMapping.find().distinct('hotelId'),
    GoogleSyncLog.countDocuments({ status: 'failed' }), GoogleSyncLog.findOne().sort({ createdAt: -1 }).lean(),
  ]);
  const ids = new Set(mapped.map(String));
  const eligible = list.filter((x) => x.eligible);
  ok(res, {
    ...statusPayload(settings),
    counts: {
      total: list.length, eligible: eligible.length, ineligible: list.length - eligible.length,
      mapped: list.filter((x) => ids.has(String(x.hotel._id))).length,
      unmapped: eligible.filter((x) => !ids.has(String(x.hotel._id))).length,
      failedRuns: failed,
    },
    lastRunAt: lastRun?.createdAt || null,
  });
});

export const updateSettings = asyncHandler(async (req, res) => {
  const s = await g.loadSettings();
  s.set({ ...req.valid.body, updatedBy: req.user._id });
  await s.save();
  await audit(req, { action: 'google_hotels.settings.update', entityType: 'GoogleHotelsSettings', entityId: s._id, summary: g.deriveStatus(s) });
  ok(res, statusPayload(s));
});

export const properties = asyncHandler(async (req, res) => {
  const { page, limit, filter } = req.valid.query;
  const [list, mappings] = await Promise.all([g.evaluateHotels(), GooglePropertyMapping.find().lean()]);
  const byHotel = new Map(mappings.map((m) => [String(m.hotelId), m]));
  const rows = list.map(({ hotel, rooms, reasons, eligible }) => {
    const m = byHotel.get(String(hotel._id));
    return {
      hotelId: hotel._id, hotelName: hotel.hotelName, city: hotel.city, slug: hotel.slug, eligible, reasons,
      mapped: Boolean(m), googleHotelId: m?.googleHotelId || '', googlePlaceId: m?.googlePlaceId || '',
      landingUrl: g.landingUrl(hotel.slug),
      rooms: rooms.map((r) => {
        const x = m?.rooms.find((i) => String(i.roomId) === String(r._id));
        return { roomId: r._id, roomName: r.roomName, mealPlan: r.mealPlan, googleRoomId: x?.googleRoomId || '', ratePlanId: x?.ratePlanId || '' };
      }),
    };
  }).filter((r) => ({ all: true, mapped: r.mapped, unmapped: r.eligible && !r.mapped, eligible: r.eligible, ineligible: !r.eligible })[filter]);
  paginated(res, rows.slice((page - 1) * limit, page * limit), { page, limit, total: rows.length });
});

const findOne = async (hotelId) => {
  const [item] = await g.evaluateHotels({ _id: hotelId });
  if (!item) throw ApiError.notFound('Hotel not found', 'HOTEL_NOT_FOUND');
  return item;
};

export const saveMapping = asyncHandler(async (req, res) => {
  const { hotel, rooms, eligible, reasons } = await findOne(req.valid.params.id);
  if (!eligible) throw ApiError.conflict('This hotel is not eligible for mapping', 'HOTEL_INELIGIBLE', { reasons });
  const b = req.valid.body;
  const own = new Set(rooms.map((r) => String(r._id)));
  const current = await GooglePropertyMapping.findOne({ hotelId: hotel._id });
  const roomInput = b.rooms ?? current?.rooms ?? rooms.map((r) => ({ roomId: r._id, googleRoomId: String(r._id), ratePlanId: `${r._id}-${r.mealPlan}` }));
  if (b.rooms && b.rooms.some((r) => !own.has(r.roomId))) throw ApiError.badRequest('Room does not belong to this hotel', 'INVALID_ROOM');
  const googleHotelId = b.googleHotelId || current?.googleHotelId || String(hotel._id);
  if (await GooglePropertyMapping.exists({ googleHotelId, hotelId: { $ne: hotel._id } })) throw ApiError.conflict('Google Hotel ID already in use', 'DUPLICATE_GOOGLE_ID');
  const doc = await GooglePropertyMapping.findOneAndUpdate(
    { hotelId: hotel._id },
    { $set: { googleHotelId, googlePlaceId: b.googlePlaceId ?? current?.googlePlaceId, rooms: roomInput, updatedBy: req.user._id } },
    { upsert: true, returnDocument: 'after' },
  );
  await audit(req, { action: 'google_hotels.mapping.save', entityType: 'Hotel', entityId: hotel._id, summary: googleHotelId });
  ok(res, doc);
});

export const removeMapping = asyncHandler(async (req, res) => {
  await GooglePropertyMapping.deleteOne({ hotelId: req.valid.params.id });
  await audit(req, { action: 'google_hotels.mapping.remove', entityType: 'Hotel', entityId: req.valid.params.id, summary: 'removed' });
  ok(res, { removed: true });
});

/** Read-only preview of what would be sent. */
export const ari = asyncHandler(async (req, res) => {
  const { hotel, rooms } = await findOne(req.valid.params.id);
  const mapping = await GooglePropertyMapping.findOne({ hotelId: hotel._id }).lean();
  if (!mapping) throw ApiError.conflict('Map this hotel first', 'NOT_MAPPED');
  const checkIn = toISODate(addDays(todayIST(), 1));
  ok(res, {
    hotelName: hotel.hotelName, rooms: await g.buildAri(mapping, rooms),
    sampleLandingUrl: g.landingUrl(hotel.slug, { checkIn, checkOut: toISODate(addDays(todayIST(), 2)) }),
  });
});

/** Local validation only: nothing is transmitted to Google. */
export const dryRun = asyncHandler(async (req, res) => {
  const [list, mappings] = await Promise.all([g.evaluateHotels(), GooglePropertyMapping.find().lean()]);
  const byId = new Map(list.map((x) => [String(x.hotel._id), x]));
  const logs = [];
  for (const m of mappings) {
    const item = byId.get(String(m.hotelId));
    const errors = item ? [...item.reasons] : ['Hotel no longer exists'];
    let days = [];
    if (item?.eligible) {
      const rooms = await g.buildAri(m, item.rooms);
      days = rooms.flatMap((r) => r.days);
      for (const r of rooms) {
        if (!r.googleRoomId || !r.ratePlanId) errors.push(`${r.roomName}: room / rate plan not mapped`);
        const missing = r.days.filter((d) => d.state === 'no_data').length;
        if (missing) errors.push(`${r.roomName}: ${missing} nights have no inventory`);
      }
    }
    logs.push({
      type: 'dry_run', status: errors.length ? 'failed' : 'passed', hotelId: m.hotelId, nights: days.length,
      availableNights: days.filter((d) => d.state === 'open').length, errorMessages: errors, triggeredBy: req.user._id,
    });
  }
  if (logs.length) await GoogleSyncLog.insertMany(logs);
  await audit(req, { action: 'google_hotels.dry_run', entityType: 'GoogleSyncLog', summary: `${logs.length} hotels` });
  ok(res, { checked: logs.length, failed: logs.filter((l) => l.status === 'failed').length, sentToGoogle: false });
});

export const logs = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.valid.query;
  const filter = status ? { status } : {};
  const [items, total] = await Promise.all([
    GoogleSyncLog.find(filter).populate('hotelId', 'hotelName').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    GoogleSyncLog.countDocuments(filter),
  ]);
  paginated(res, items, { page, limit, total });
});