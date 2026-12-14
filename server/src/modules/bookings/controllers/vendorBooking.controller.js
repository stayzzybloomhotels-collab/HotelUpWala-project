import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { Booking, Hotel, Room, RoomInventory, Commission, VendorLedger } from '../../../models/index.js';
import * as svc from '../services/booking.service.js';
import { vendorBookingView, invoiceView } from '../../../services/serializers.js';
import { escapeRegex } from '../../../utils/slug.js';
import { parseDateOnly, todayIST, addDays } from '../../../utils/dates.js';
import { round2 } from '../../../utils/money.js';
import { audit } from '../../audit/services/audit.service.js';
import { vendorOwnsHotel } from '../../../middlewares/auth.js';
import { ROLES } from '../../../constants/index.js';

/** Object-level authorisation: the vendor id comes from the verified token (req.vendor), never from the request. */
const owned = async (req, id) => {
  const b = await Booking.findOne({ _id: id, vendorId: req.vendor._id });
  if (!b) throw ApiError.notFound('Booking not found', 'BOOKING_NOT_FOUND');
  if (!vendorOwnsHotel(req, b.hotelId)) throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
  return b;
};
const PAID_STATES = ['confirmed', 'pending', 'completed'];

function rangeFilter(from, to) {
  if (!from && !to) return {};
  return {
    createdAt: {
      ...(from && { $gte: parseDateOnly(from) }),
      ...(to && { $lt: addDays(parseDateOnly(to), 1) }),
    },
  };
}

async function propertyPerformance(vendorId, hotelId, range, assignedHotelIds) {
  const properties = await Hotel.find({
    vendorId,
    deletedAt: null,
    ...(hotelId
      ? { _id: hotelId }
      : assignedHotelIds?.length ? { _id: { $in: assignedHotelIds } } : {}),
  }).select('_id hotelName city approvalStatus isActive vendorActive').lean();
  if (!properties.length) return [];
  const hotelIds = properties.map((hotel) => hotel._id);
  const [roomCounts, bookingCounts, inventoryCounts] = await Promise.all([
    Room.aggregate([
      { $match: { vendorId, hotelId: { $in: hotelIds }, deletedAt: null } },
      { $group: { _id: '$hotelId', roomTypes: { $sum: 1 } } },
    ]),
    Booking.aggregate([
      {
        $match: {
          vendorId,
          hotelId: { $in: hotelIds },
          bookingStatus: { $in: PAID_STATES },
          ...range,
        },
      },
      {
        $group: {
          _id: '$hotelId',
          bookings: { $sum: 1 },
          grossRevenue: { $sum: '$totalAmount' },
          netEarnings: { $sum: '$commissionSnapshot.vendorNet' },
        },
      },
    ]),
    RoomInventory.aggregate([
      {
        $match: {
          vendorId,
          hotelId: { $in: hotelIds },
          date: range.createdAt
            ? { $gte: range.createdAt.$gte || todayIST(), $lte: range.createdAt.$lt ? addDays(range.createdAt.$lt, -1) : todayIST() }
            : todayIST(),
        },
      },
      {
        $group: {
          _id: '$hotelId',
          totalRooms: { $sum: '$totalRooms' },
          bookedRooms: { $sum: '$bookedRooms' },
        },
      },
    ]),
  ]);
  const roomMap = new Map(roomCounts.map((row) => [String(row._id), row.roomTypes]));
  const bookingMap = new Map(bookingCounts.map((row) => [String(row._id), row]));
  const inventoryMap = new Map(inventoryCounts.map((row) => [String(row._id), row]));
  return properties.map((hotel) => {
    const key = String(hotel._id);
    const booking = bookingMap.get(key) || {};
    const inventory = inventoryMap.get(key) || {};
    const occupancyRate = inventory.totalRooms
      ? round2((inventory.bookedRooms / inventory.totalRooms) * 100)
      : null;
    return {
      hotelId: hotel._id,
      hotelName: hotel.hotelName,
      city: hotel.city,
      approvalStatus: hotel.approvalStatus,
      isActive: hotel.isActive,
      vendorActive: hotel.vendorActive,
      roomTypes: roomMap.get(key) || 0,
      bookings: booking.bookings || 0,
      occupancyRate,
      grossRevenue: round2(booking.grossRevenue || 0),
      netEarnings: round2(booking.netEarnings || 0),
    };
  });
}

export const list = asyncHandler(async (req, res) => {
  const {
    page, limit, status, hotelId, from, to, q, cancellationRequests,
    paymentStatus, todayCheckIn, todayCheckOut, currentlyStaying, upcomingCheckOut,
  } = req.valid.query;
  const f = { vendorId: req.vendor._id, bookingStatus: status ? status : { $nin: ['payment_pending', 'failed', 'expired'] } }; // unpaid checkouts are not the vendor's business
  if (hotelId) {
    if (!vendorOwnsHotel(req, hotelId)) throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
    f.hotelId = hotelId;
  } else if (req.user.role === ROLES.VENDOR_STAFF) {
    f.hotelId = { $in: req.user.assignedHotels || [] };
  }
  if (paymentStatus) f.paymentStatus = paymentStatus;
  const today = todayIST();
  if (todayCheckIn) {
    f.checkIn = today;
    f.bookingStatus = 'confirmed';
  }
  if (todayCheckOut) {
    f.checkOut = today;
    f.bookingStatus = 'confirmed';
  }
  if (upcomingCheckOut) {
    f.checkOut = { $gte: today };
    f.bookingStatus = 'confirmed';
  }
  if (currentlyStaying) {
    f.checkIn = { $lte: today };
    f.checkOut = { $gt: today };
    f.bookingStatus = 'confirmed';
  }
  if ((from || to) && !todayCheckIn && !todayCheckOut && !currentlyStaying && !upcomingCheckOut) {
    f.checkIn = { ...(from && { $gte: parseDateOnly(from) }), ...(to && { $lte: parseDateOnly(to) }) };
  }
  if (cancellationRequests) f['cancellationRequest.status'] = 'requested';
  if (q) { const rx = { $regex: escapeRegex(q), $options: 'i' }; f.$or = [{ bookingNumber: rx }, { 'guestDetails.primary.name': rx }]; }
  const [items, total] = await Promise.all([Booking.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Booking.countDocuments(f)]);
  paginated(res, items.map(vendorBookingView), { page, limit, total });
});
export const detail = asyncHandler(async (req, res) => ok(res, vendorBookingView(await owned(req, req.valid.params.id))));
export const invoice = asyncHandler(async (req, res) => {
  const booking = await owned(req, req.valid.params.id);
  if (!booking.invoice?.number) throw ApiError.conflict('An invoice is issued once the booking is confirmed', 'NO_INVOICE');
  ok(res, invoiceView(booking));
});
export const decide = (accept) => asyncHandler(async (req, res) => {
  const b = await owned(req, req.valid.params.id);
  const r = await svc.vendorDecide(b, req.user, accept, req.valid.body?.reason);
  await audit(req, { action: accept ? 'booking.vendor_accept' : 'booking.vendor_reject', entityType: 'Booking', entityId: b._id, summary: req.valid.body?.reason });
  ok(res, vendorBookingView(r.booking));
});
export const checkIn = asyncHandler(async (req, res) => ok(res, vendorBookingView(await svc.checkInGuest(await owned(req, req.valid.params.id), req.user))));
export const checkOut = asyncHandler(async (req, res) => ok(res, vendorBookingView(await svc.checkOutGuest(await owned(req, req.valid.params.id), req.user))));
export const noShow = asyncHandler(async (req, res) => { const r = await svc.markNoShow(await owned(req, req.valid.params.id), req.user); ok(res, vendorBookingView(r.booking)); });
/** Hotel-initiated cancellation: the guest is refunded in full (including platform fee) and the vendor earnings are reversed. */
export const cancel = asyncHandler(async (req, res) => {
  const b = await owned(req, req.valid.params.id);
  const r = await svc.cancelBooking(b._id, { user: req.user, mode: 'vendor' }, { reason: req.valid.body.reason, fullRefund: true });
  await audit(req, { action: 'booking.vendor_cancel', entityType: 'Booking', entityId: b._id, summary: req.valid.body.reason });
  ok(res, vendorBookingView(r.booking));
});

export const dashboard = asyncHandler(async (req, res) => {
  const vendorId = req.vendor._id;
  const { hotelId, from, to } = req.valid.query;
  if (hotelId && !vendorOwnsHotel(req, hotelId)) throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
  if (hotelId && !(await Hotel.exists({ _id: hotelId, vendorId, deletedAt: null }))) {
    throw ApiError.notFound('Hotel not found', 'HOTEL_NOT_FOUND');
  }
  const today = todayIST();
  const tomorrow = addDays(today, 1);
  const monthStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
  const nextMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1));
  const scope = {
    vendorId,
    ...(hotelId ? { hotelId } : req.user.role === ROLES.VENDOR_STAFF ? { hotelId: { $in: req.user.assignedHotels || [] } } : {}),
  };
  const bookingRange = rangeFilter(from, to);
  const propertyBookingIds = hotelId
    ? await Booking.find({ vendorId, hotelId }).select('_id').lean()
    : [];
  const ledgerScope = hotelId
    ? { bookingId: { $in: propertyBookingIds.map((booking) => booking._id) } }
    : {};
  const ledgerRange = from || to
    ? { createdAt: { ...(from && { $gte: parseDateOnly(from) }), ...(to && { $lt: addDays(parseDateOnly(to), 1) }) } }
    : { createdAt: { $gte: monthStart, $lt: nextMonth } };
  const [properties, activeProperties, pendingProperties, totalRoomTypes, roomCapacity, todayReservations, totalBookings, checkIns, checkOuts, pending, avail, recent, monthly, cancelReq, performance] = await Promise.all([
    Hotel.countDocuments({ ...scope, deletedAt: null }),
    Hotel.countDocuments({ ...scope, deletedAt: null, isActive: true, approvalStatus: 'approved' }),
    Hotel.countDocuments({ ...scope, deletedAt: null, approvalStatus: 'pending' }),
    Room.countDocuments({ ...scope, deletedAt: null }),
    Room.aggregate([{ $match: { ...scope, deletedAt: null } }, { $group: { _id: null, rooms: { $sum: '$totalRooms' } } }]),
    Booking.countDocuments({ ...scope, createdAt: { $gte: today, $lt: tomorrow }, bookingStatus: { $in: PAID_STATES } }),
    Booking.countDocuments({ ...scope, bookingStatus: { $in: PAID_STATES }, ...bookingRange }),
    Booking.countDocuments({ ...scope, bookingStatus: 'confirmed', checkIn: today }),
    Booking.countDocuments({ ...scope, bookingStatus: 'confirmed', checkOut: today }),
    Booking.countDocuments({ ...scope, bookingStatus: 'pending', ...bookingRange }),
    RoomInventory.aggregate([{ $match: { ...scope, date: today, status: 'open' } }, { $group: { _id: null, available: { $sum: '$availableRooms' }, booked: { $sum: '$bookedRooms' }, total: { $sum: '$totalRooms' } } }]),
    Booking.find({ ...scope, bookingStatus: { $nin: ['payment_pending', 'failed', 'expired'] }, ...bookingRange }).sort({ createdAt: -1 }).limit(5).lean(),
    VendorLedger.aggregate([{ $match: { vendorId, type: 'booking_credit', ...ledgerScope, ...ledgerRange } }, { $group: { _id: null, gross: { $sum: '$grossAmount' }, commission: { $sum: '$commissionAmount' }, net: { $sum: '$pendingDelta' }, bookings: { $sum: 1 } } }]),
    Booking.countDocuments({ ...scope, 'cancellationRequest.status': 'requested', ...bookingRange }),
    propertyPerformance(vendorId, hotelId, bookingRange, req.user.role === ROLES.VENDOR_STAFF ? req.user.assignedHotels : undefined),
  ]);
  ok(res, {
    totalProperties: properties, activeProperties, pendingProperties, totalRoomTypes, totalRooms: roomCapacity[0]?.rooms ?? 0, todaysReservations: todayReservations, totalBookings, todaysCheckIns: checkIns, todaysCheckOuts: checkOuts, pendingBookings: pending, cancellationRequests: cancelReq,
    availableRoomsToday: avail[0]?.available ?? 0, totalRoomsToday: avail[0]?.total ?? 0,
    occupancyRate: avail[0]?.total ? round2((avail[0].booked / avail[0].total) * 100) : null,
    monthlyRevenue: { month: from || monthStart.toISOString().slice(0, 7), bookings: monthly[0]?.bookings ?? 0, grossBookingValue: round2(monthly[0]?.gross ?? 0), platformCommission: round2(monthly[0]?.commission ?? 0), netEarnings: round2(monthly[0]?.net ?? 0) },
    recentBookings: recent.map(vendorBookingView),
    propertyPerformance: performance,
  });
});

export const analytics = asyncHandler(async (req, res) => {
  const vendorId = req.vendor._id;
  const { hotelId, from, to } = req.valid.query;
  if (hotelId && !vendorOwnsHotel(req, hotelId)) throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
  if (hotelId && !(await Hotel.exists({ _id: hotelId, vendorId, deletedAt: null }))) {
    throw ApiError.notFound('Hotel not found', 'HOTEL_NOT_FOUND');
  }
  const scope = {
    vendorId,
    ...(hotelId ? { hotelId } : req.user.role === ROLES.VENDOR_STAFF ? { hotelId: { $in: req.user.assignedHotels || [] } } : {}),
  };
  const bookingRange = rangeFilter(from, to);
  const inventoryRange = from || to
    ? { date: { ...(from && { $gte: parseDateOnly(from) }), ...(to && { $lte: parseDateOnly(to) }) } }
    : {};
  const [bookings, inventory, propertyPerformanceData] = await Promise.all([
    Booking.find({
      ...scope,
      bookingStatus: { $nin: ['payment_pending', 'failed', 'expired'] },
      ...bookingRange,
    }).lean(),
    RoomInventory.aggregate([
      { $match: { ...scope, ...inventoryRange } },
      { $group: { _id: null, totalRooms: { $sum: '$totalRooms' }, bookedRooms: { $sum: '$bookedRooms' } } },
    ]),
    propertyPerformance(vendorId, hotelId, bookingRange, req.user.role === ROLES.VENDOR_STAFF ? req.user.assignedHotels : undefined),
  ]);
  const paid = bookings.filter((b) => PAID_STATES.includes(b.bookingStatus));
  const cancelled = bookings.filter((b) => b.bookingStatus === 'cancelled');
  const roomRevenue = paid.reduce((sum, b) => sum + (b.priceSnapshot?.roomCharges || 0) + (b.priceSnapshot?.extraGuestCharges || 0), 0);
  const occupiedRoomNights = paid.reduce((sum, b) => sum + (b.nights || 0) * (b.roomQuantity || 1), 0);
  const grossRevenue = paid.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
  const adr = occupiedRoomNights ? round2(roomRevenue / occupiedRoomNights) : 0;
  const availableRoomNights = inventory[0]?.totalRooms || 0;
  const revpar = availableRoomNights ? round2(roomRevenue / availableRoomNights) : 0;
  const cancellationRate = bookings.length ? round2((cancelled.length / bookings.length) * 100) : 0;
  const monthlyMap = new Map();
  paid.forEach((b) => {
    const month = b.createdAt?.toISOString().slice(0, 7) || 'unknown';
    const current = monthlyMap.get(month) || { month, bookings: 0, revenue: 0 };
    current.bookings += 1;
    current.revenue = round2(current.revenue + (b.totalAmount || 0));
    monthlyMap.set(month, current);
  });
  ok(res, {
    period: { from: from || null, to: to || null },
    totals: {
      bookings: paid.length,
      cancellations: cancelled.length,
      grossRevenue: round2(grossRevenue),
      roomRevenue: round2(roomRevenue),
      occupiedRoomNights,
      availableRoomNights,
      adr,
      revpar,
      cancellationRate,
    },
    monthlyTrend: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
    bookingSources: null,
    propertyPerformance: propertyPerformanceData,
  });
});
export { Commission, addDays };
