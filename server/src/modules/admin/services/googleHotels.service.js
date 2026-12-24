import env from '../../../config/env.js';
import { Hotel, Room, RoomInventory, Vendor, GoogleHotelsSettings } from '../../../models/index.js';
import { getSettings as getPlatformSettings } from '../../../services/settingsService.js';
import { taxRateFor } from '../../bookings/services/pricing.service.js';
import { addDays, eachDay, todayIST, toISODate } from '../../../utils/dates.js';
import { round2 } from '../../../utils/money.js';
import { SITE_ORIGIN } from '../../hotels/services/sitemap.service.js';

/** No connector to Google exists yet. Flip only together with a certified implementation. */
export const CONNECTOR_IMPLEMENTED = false;
const WINDOW_DAYS = 30;

export const loadSettings = () => GoogleHotelsSettings.findOneAndUpdate(
  { key: 'google_hotels' }, { $setOnInsert: { key: 'google_hotels' } }, { upsert: true, returnDocument: 'after' },
);

/** Status is always derived, never chosen. "testing", "live" and "sync_failed" need a real connector. */
export function deriveStatus(s) {
  if (!s.enabled) return 'disabled';
  if (s.partnerApproval === 'not_applied') return 'not_connected';
  if (s.partnerApproval === 'pending') return 'approval_pending';
  if (!env.GOOGLE_HOTELS_PARTNER_KEY) return 'credentials_required';
  if (!s.hotelCenterAccountId) return 'configuration_required';
  return 'ready_for_testing';
}

/** Returns every non-deleted hotel with the reasons (if any) that block it from Google. */
export async function evaluateHotels(match = {}) {
  const today = todayIST();
  const hotels = await Hotel.find({ deletedAt: null, ...match }).sort({ hotelName: 1 }).lean();
  const ids = hotels.map((h) => h._id);
  const [publicIds, vendors, rooms] = await Promise.all([
    Hotel.find({ ...Hotel.publicFilter(), _id: { $in: ids } }).distinct('_id'),
    Vendor.find({ _id: { $in: hotels.map((h) => h.vendorId) }, approvalStatus: 'approved' }).distinct('_id'),
    Room.find({ hotelId: { $in: ids }, active: true, deletedAt: null }).lean(),
  ]);
  const sellable = await RoomInventory.find({
    roomId: { $in: rooms.map((r) => r._id) }, date: { $gte: today, $lt: addDays(today, WINDOW_DAYS) },
    status: 'open', availableRooms: { $gt: 0 }, price: { $gt: 0 }, minNights: { $lte: 7 },
  }).distinct('hotelId');
  const set = (list) => new Set(list.map(String));
  const [isPublic, vendorOk, hasStock] = [set(publicIds), set(vendors), set(sellable)];

  return hotels.map((hotel) => {
    const own = rooms.filter((r) => String(r.hotelId) === String(hotel._id));
    const reasons = [];
    if (hotel.approvalStatus !== 'approved') reasons.push('Hotel not approved');
    if (!hotel.isActive) reasons.push('Hotel inactive');
    if (!vendorOk.has(String(hotel.vendorId)) || !hotel.vendorActive) reasons.push('Vendor not active');
    if (hotel.publiclyVisible === false) reasons.push('Hidden from public');
    if (!reasons.length && !isPublic.has(String(hotel._id))) reasons.push('Not publicly visible');
    if (!hotel.address?.line1 || !hotel.city || !hotel.state || !hotel.postalCode) reasons.push('Incomplete address / PIN code');
    if (typeof hotel.latitude !== 'number' || typeof hotel.longitude !== 'number') reasons.push('Missing latitude / longitude');
    if (!hotel.images?.length) reasons.push('No photos');
    if (!own.length) reasons.push('No active rooms');
    else if (own.some((r) => !(r.basePrice > 0))) reasons.push('Invalid room price');
    if (own.length && !hasStock.has(String(hotel._id))) reasons.push(`No sellable inventory in next ${WINDOW_DAYS} nights`);
    return { hotel, rooms: own, reasons, eligible: reasons.length === 0 };
  });
}

/** Date-wise rates and availability from RoomInventory only. A missing row is "no data", never basePrice. */
export async function buildAri(mapping, rooms, days = WINDOW_DAYS) {
  const from = todayIST();
  const dates = eachDay(from, addDays(from, days - 1));
  const [rows, { taxSlabs }] = await Promise.all([
    RoomInventory.find({ roomId: { $in: rooms.map((r) => r._id) }, date: { $gte: from, $lte: dates.at(-1) } }).lean(),
    getPlatformSettings(),
  ]);
  const byKey = new Map(rows.map((r) => [`${r.roomId}:${toISODate(r.date)}`, r]));
  return rooms.map((room) => {
    const m = mapping.rooms.find((x) => String(x.roomId) === String(room._id));
    return {
      roomId: room._id, roomName: room.roomName, googleRoomId: m?.googleRoomId, ratePlanId: m?.ratePlanId,
      mealPlan: room.mealPlan, baseOccupancy: room.baseOccupancy, maxGuests: room.maxGuests,
      days: dates.map((d) => {
        const date = toISODate(d);
        const r = byKey.get(`${room._id}:${date}`);
        if (!r) return { date, state: 'no_data', available: 0 };
        const closed = r.status !== 'open';
        const taxPercent = taxRateFor(r.price, taxSlabs);
        return {
          date, state: closed ? 'stop_sell' : r.availableRooms > 0 ? 'open' : 'sold_out',
          available: closed ? 0 : r.availableRooms, price: r.price, taxPercent,
          priceWithTax: round2(r.price * (1 + taxPercent / 100)), extraGuestPrice: r.extraGuestPrice, minNights: r.minNights,
        };
      }),
    };
  });
}

/** Existing customer hotel page; it already reads these query parameters. */
export function landingUrl(slug, { checkIn, checkOut, adults = 2, children = 0, rooms = 1 } = {}) {
  const q = new URLSearchParams(Object.entries({ checkIn, checkOut, adults, children, rooms }).filter(([, v]) => v !== undefined));
  return `${SITE_ORIGIN}/hotels/${encodeURIComponent(slug)}?${q}`;
}