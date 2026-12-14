import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import { VendorLedger, Payout, Hotel, Booking } from '../../../models/index.js';
import { getBalances } from '../services/ledger.service.js';
import * as payouts from '../services/payout.service.js';
import { parseDateOnly, addDays } from '../../../utils/dates.js';
import { toCsv, sendCsv } from '../../../utils/csv.js';
import { round2 } from '../../../utils/money.js';
import { audit } from '../../audit/services/audit.service.js';
import ApiError from '../../../utils/ApiError.js';
import { vendorOwnsHotel } from '../../../middlewares/auth.js';
import { ROLES } from '../../../constants/index.js';

const dateFilter = (from, to) => (from || to ? { createdAt: { ...(from && { $gte: parseDateOnly(from) }), ...(to && { $lt: addDays(parseDateOnly(to), 1) }) } } : {});

async function bookingScope(req) {
  const { hotelId } = req.valid.query;
  if (!hotelId && req.user.role !== ROLES.VENDOR_STAFF) return {};
  if (hotelId && !vendorOwnsHotel(req, hotelId)) throw ApiError.forbidden('This staff account is not assigned to this property', 'PROPERTY_ACCESS_DENIED');
  if (hotelId && !(await Hotel.exists({ _id: hotelId, vendorId: req.vendor._id, deletedAt: null }))) {
    throw ApiError.notFound('Hotel not found', 'HOTEL_NOT_FOUND');
  }
  const ids = await Booking.find({
    vendorId: req.vendor._id,
    ...(hotelId ? { hotelId } : { hotelId: { $in: req.user.assignedHotels || [] } }),
  }).select('_id').lean();
  return { bookingId: { $in: ids.map((b) => b._id) } };
}

/** Everything below is derived from the vendor's own ledger (vendor id from the token). */
export const summary = asyncHandler(async (req, res) => ok(res, await getBalances(req.vendor._id, await bookingScope(req))));

export const transactions = asyncHandler(async (req, res) => {
  const { page, limit, type, from, to } = req.valid.query;
  const f = { vendorId: req.vendor._id, ...(type && { type }), ...dateFilter(from, to), ...(await bookingScope(req)) };
  const [items, total] = await Promise.all([VendorLedger.find(f).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), VendorLedger.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});

export const listPayouts = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const f = { vendorId: req.vendor._id };
  const [items, total] = await Promise.all([Payout.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Payout.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});
export const requestPayout = asyncHandler(async (req, res) => {
  const p = await payouts.requestPayout(req.vendor, req.user, req.valid.body);
  await audit(req, { action: 'payout.request', entityType: 'Payout', entityId: p._id, summary: `₹${p.amount}` });
  created(res, p);
});
export const cancelPayout = asyncHandler(async (req, res) => ok(res, await payouts.cancelPayout(req.valid.params.id, req.vendor)));

/** Statement of ledger activity for a period: JSON or CSV download, with a running available balance. */
export const statement = asyncHandler(async (req, res) => {
  const { from, to, format } = req.valid.query;
  const scope = await bookingScope(req);
  const prior = from ? await VendorLedger.aggregate([{ $match: { vendorId: req.vendor._id, ...scope, createdAt: { $lt: parseDateOnly(from) } } }, { $group: { _id: null, a: { $sum: '$availableDelta' } } }]) : [];
  const entries = await VendorLedger.find({ vendorId: req.vendor._id, ...scope, ...dateFilter(from, to) }).sort({ createdAt: 1, _id: 1 }).limit(20000).lean();
  let running = round2(prior[0]?.a || 0); const opening = running;
  const rows = entries.map((e) => { running = round2(running + e.availableDelta); return { date: e.createdAt, type: e.type, description: e.description, pendingChange: e.pendingDelta, availableChange: e.availableDelta, paidOut: e.paidDelta, gross: e.grossAmount, commission: e.commissionAmount, availableBalance: running }; });
  if (format === 'csv') {
    return sendCsv(res, `statement-${from || 'start'}-${to || 'today'}.csv`, toCsv(rows, [
      { header: 'Date', key: 'date' }, { header: 'Type', key: 'type' }, { header: 'Description', key: 'description' }, { header: 'Pending change', key: 'pendingChange' },
      { header: 'Available change', key: 'availableChange' }, { header: 'Paid out', key: 'paidOut' }, { header: 'Gross booking value', key: 'gross' }, { header: 'Commission', key: 'commission' }, { header: 'Available balance', key: 'availableBalance' }]));
  }
  ok(res, { from, to, openingAvailableBalance: opening, closingAvailableBalance: running, entries: rows });
});
