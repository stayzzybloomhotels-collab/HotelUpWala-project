import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { RoomInventory, Room } from '../../../models/index.js';
import { parseDateOnly, eachDay, todayIST, addDays, nightsBetween } from '../../../utils/dates.js';
import { updateDates, ensureInventory, getCalendar } from '../services/inventory.service.js';
import { getSettings } from '../../../services/settingsService.js';
import { ownedRoom, ownedHotel } from '../../hotels/controllers/vendorHotel.controller.js';
import { audit } from '../../audit/services/audit.service.js';
import { assertMinimumRoomPrice, exceedsPriceChangeLimit } from '../../../utils/rateRules.js';
import { HOTEL_STATUS, ROLES } from '../../../constants/index.js';
import { createVendorChangeRequest } from '../../hotels/controllers/vendorHotel.controller.js';

async function expand({ from, to, weekdays }) {
  const s = await getSettings();
  const f = parseDateOnly(from); const t = parseDateOnly(to);
  if (f < todayIST()) throw ApiError.badRequest('Past dates cannot be edited', 'PAST_DATES');
  if (nightsBetween(f, t) > 400) throw ApiError.badRequest('Date range too long (max 400 days)', 'RANGE_TOO_LONG');
  if (t > addDays(todayIST(), s.inventoryHorizonDays + 30)) throw ApiError.badRequest('Date is beyond the bookable horizon', 'BEYOND_HORIZON');
  const days = eachDay(f, t).filter((d) => !weekdays || weekdays.includes(d.getUTCDay()));
  if (!days.length) throw ApiError.badRequest('No dates match the selected weekdays', 'NO_DATES');
  return days;
}

export const calendar = asyncHandler(async (req, res) => {
  const room = await ownedRoom(req, req.valid.params.id);
  const { from, to } = req.valid.query;
  if (nightsBetween(parseDateOnly(from), parseDateOnly(to)) > 370) throw ApiError.badRequest('Range too long (max 370 days)', 'RANGE_TOO_LONG');
  await ensureInventory(room, { from: parseDateOnly(from) > todayIST() ? parseDateOnly(from) : todayIST(), to: parseDateOnly(to) }); // fill any gap so the calendar is complete
  const rows = await getCalendar(room._id, parseDateOnly(from), parseDateOnly(to));
  ok(res, rows.map((r) => ({ date: r.date.toISOString().slice(0, 10), totalRooms: r.totalRooms, availableRooms: r.availableRooms, blockedRooms: r.blockedRooms, reservedRooms: r.reservedRooms, bookedRooms: r.bookedRooms, price: r.price, extraGuestPrice: r.extraGuestPrice, minNights: r.minNights, status: r.status })));
});

async function apply(req, res, patch, action) {
  const room = await ownedRoom(req, req.valid.params.id);
  const hotel = await ownedHotel(req, room.hotelId);
  const draftEditable = [HOTEL_STATUS.DRAFT, HOTEL_STATUS.REJECTED].includes(hotel.approvalStatus);
  if (!draftEditable && hotel.approvalStatus !== HOTEL_STATUS.APPROVED) {
    throw ApiError.conflict('Inventory cannot be changed while the property is under review or suspended', 'PROPERTY_LOCKED');
  }
  const days = await expand(req.valid.body);
  const settings = patch.price !== undefined || patch.extraGuestPrice !== undefined ? await getSettings() : null;
  if (patch.price !== undefined) assertMinimumRoomPrice(patch.price, settings);
  await ensureInventory(room, { from: days[0], to: days.at(-1) });
  let currentRows = [];
  const requestedRatePatch = {};
  if (settings) {
    currentRows = await RoomInventory.find({ roomId: room._id, date: { $in: days } })
      .select('date price extraGuestPrice')
      .lean();
    for (const row of currentRows) {
      if (patch.price !== undefined && exceedsPriceChangeLimit(row.price, patch.price, settings)) requestedRatePatch.price = patch.price;
      if (patch.extraGuestPrice !== undefined) {
        if (exceedsPriceChangeLimit(row.extraGuestPrice || 0, patch.extraGuestPrice, settings)) requestedRatePatch.extraGuestPrice = patch.extraGuestPrice;
      }
    }
  }
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED && Object.keys(requestedRatePatch).length) {
    if (req.user.role === ROLES.VENDOR_STAFF) {
      throw ApiError.forbidden('Only the vendor owner can request admin review for large rate changes', 'STAFF_PROPERTY_CHANGE_DENIED');
    }
    if (hotel.changeRequests.some((request) => request.status === 'pending')) {
      throw ApiError.conflict('There is already a change request awaiting review', 'CHANGE_REQUEST_PENDING');
    }
  }
  const directPatch = { ...patch };
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED) {
    for (const key of Object.keys(requestedRatePatch)) delete directPatch[key];
  }
  const result = await updateDates(room, days, directPatch);
  let changeRequest;
  if (hotel.approvalStatus === HOTEL_STATUS.APPROVED && Object.keys(requestedRatePatch).length) {
    const oldValue = currentRows.map((row) => ({
      date: row.date.toISOString().slice(0, 10),
      price: row.price,
      extraGuestPrice: row.extraGuestPrice,
    }));
    const newValue = oldValue.map((row) => ({
      ...row,
      ...(requestedRatePatch.price !== undefined ? { price: requestedRatePatch.price } : {}),
      ...(requestedRatePatch.extraGuestPrice !== undefined ? { extraGuestPrice: requestedRatePatch.extraGuestPrice } : {}),
    }));
    changeRequest = await createVendorChangeRequest(req, hotel, {
      entityType: 'inventory',
      operation: 'rate_update',
      roomId: room._id,
      changes: { dates: days.map((date) => date.toISOString().slice(0, 10)), patch: requestedRatePatch },
      oldValue,
      newValue,
    });
  }
  await audit(req, { action: `inventory.${action}`, entityType: 'Room', entityId: room._id, summary: `${action} ${days.length} dates`, meta: { from: req.valid.body.from, to: req.valid.body.to, patch } });
  ok(res, { requested: days.length, updated: result.updated, rejected: result.rejected, ...(changeRequest ? { status: 'pending', changeRequest } : {}) });
}

export const bulkUpdate = asyncHandler(async (req, res) => {
  const { from, to, weekdays, ...patch } = req.valid.body; // eslint-disable-line no-unused-vars
  await apply(req, res, patch, 'update');
});
export const block = asyncHandler(async (req, res) => {
  const room = await ownedRoom(req, req.valid.params.id);
  await apply(req, res, { blockedRooms: req.valid.body.rooms ?? room.totalRooms }, 'block');
});
export const unblock = asyncHandler(async (req, res) => apply(req, res, { blockedRooms: 0 }, 'unblock'));

/** Per-room counts for one date across a hotel: available / reserved (holds) / booked / blocked. */
export const hotelSummary = asyncHandler(async (req, res) => {
  const hotel = await ownedHotel(req, req.valid.params.hotelId);
  const date = parseDateOnly(req.valid.query.date);
  const rooms = await Room.find({ hotelId: hotel._id, deletedAt: null }).select('roomName totalRooms').lean();
  const rows = await RoomInventory.find({ hotelId: hotel._id, date }).lean();
  const byRoom = new Map(rows.map((r) => [String(r.roomId), r]));
  ok(res, { date: req.valid.query.date, rooms: rooms.map((r) => { const x = byRoom.get(String(r._id)); return { roomId: r._id, roomName: r.roomName, totalRooms: x?.totalRooms ?? 0, availableRooms: x?.availableRooms ?? 0, reservedRooms: x?.reservedRooms ?? 0, bookedRooms: x?.bookedRooms ?? 0, blockedRooms: x?.blockedRooms ?? 0, price: x?.price, status: x?.status }; }) });
});
