import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { User, Vendor, Hotel, Booking, Payment, Refund, Payout, Commission, VendorLedger } from '../../../models/index.js';
import * as svc from '../../bookings/services/booking.service.js';
import { createRefund, processRefund } from '../../payments/services/refund.service.js';
import * as payouts from '../../payouts/services/payout.service.js';
import { getBalances } from '../../payouts/services/ledger.service.js';
import { reconcilePendingPayments } from '../../payments/services/payment.service.js';
import { revokeAllForUser } from '../../auth/services/token.service.js';
import { audit } from '../../audit/services/audit.service.js';
import { escapeRegex } from '../../../utils/slug.js';
import { parseDateOnly, addDays } from '../../../utils/dates.js';
import { round2 } from '../../../utils/money.js';
import { toCsv, sendCsv } from '../../../utils/csv.js';
import { VENDOR_STATUS as VS } from '../../../constants/index.js';

const PAID = ['confirmed', 'pending', 'completed'];
const sum = async (Model, match, field) => round2((await Model.aggregate([{ $match: match }, { $group: { _id: null, t: { $sum: `$${field}` } } }]))[0]?.t || 0);

export const dashboard = asyncHandler(async (_req, res) => {
  const [customers, vendorStats, hotelStats, bookingStats, commissionStats, refundStats, payoutStats] = await Promise.all([
    User.countDocuments({ role: 'customer' }),
    Vendor.aggregate([{ $group: {
      _id: null,
      total: { $sum: 1 },
      approved: { $sum: { $cond: [{ $eq: ['$approvalStatus', VS.APPROVED] }, 1, 0] } },
      pending: { $sum: { $cond: [{ $in: ['$approvalStatus', [VS.PENDING, VS.UNDER_REVIEW]] }, 1, 0] } },
    } }]),
    Hotel.aggregate([
      { $match: { deletedAt: null } },
      { $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ['$approvalStatus', 'pending'] }, 1, 0] } },
        active: { $sum: { $cond: [{ $and: [
          { $eq: ['$approvalStatus', 'approved'] },
          { $eq: ['$isActive', true] },
          { $eq: ['$vendorActive', true] },
          { $ne: [{ $ifNull: ['$publiclyVisible', true] }, false] },
        ] }, 1, 0] } },
      } },
    ]),
    Booking.aggregate([
      { $match: { bookingStatus: { $in: [...PAID, 'cancelled', 'refund_pending', 'refunded'] } } },
      { $facet: {
      bookings: [
        { $match: { bookingStatus: { $in: [...PAID, 'cancelled', 'refund_pending', 'refunded'] }, paymentStatus: { $ne: 'unpaid' } } },
        { $count: 'count' },
      ],
      revenue: [
        { $match: { bookingStatus: { $in: PAID } } },
        { $group: { _id: null, amount: { $sum: '$totalAmount' } } },
      ],
      } },
    ]),
    Commission.aggregate([{ $group: {
      _id: null,
      gross: { $sum: '$amount' },
      reversed: { $sum: '$reversedAmount' },
    } }]),
    Refund.aggregate([
      { $match: { status: { $in: ['processed', 'pending', 'processing', 'failed'] } } },
      { $group: { _id: '$status', amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    Payout.aggregate([
      { $match: { status: { $in: ['requested', 'approved'] } } },
      { $group: { _id: null, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
  ]);
  const vendors = vendorStats[0] || {};
  const hotels = hotelStats[0] || {};
  const bookings = bookingStats[0]?.bookings[0]?.count || 0;
  const revenue = bookingStats[0]?.revenue[0]?.amount || 0;
  const refundsDone = refundStats.find((refund) => refund._id === 'processed') || {};
  const refundsPending = refundStats
    .filter((refund) => ['pending', 'processing', 'failed'].includes(refund._id))
    .reduce((totals, refund) => ({
      amount: totals.amount + refund.amount,
      count: totals.count + refund.count,
    }), { amount: 0, count: 0 });
  const pend = payoutStats[0] || {};
  ok(res, {
    totalCustomers: customers, totalVendors: vendors.total || 0, approvedVendors: vendors.approved || 0, pendingVendors: vendors.pending || 0, totalHotels: hotels.total || 0, pendingHotelApprovals: hotels.pending || 0, activeProperties: hotels.active || 0, totalBookings: bookings,
    totalRevenue: round2(revenue), platformCommission: round2((commissionStats[0]?.gross || 0) - (commissionStats[0]?.reversed || 0)),
    refunds: { processedCount: refundsDone.count || 0, processedAmount: round2(refundsDone.amount || 0), outstandingCount: refundsPending.count || 0, outstandingAmount: round2(refundsPending.amount || 0) },
    pendingPayouts: { count: pend.count || 0, amount: round2(pend.amount || 0) },
  });
});

// ---------------------------------------------------------------- customers
export const customers = asyncHandler(async (req, res) => {
  const { page, limit, q, status } = req.valid.query;
  const f = { role: 'customer', ...(status && { status }) };
  if (q) { const rx = { $regex: escapeRegex(q), $options: 'i' }; f.$or = [{ name: rx }, { email: rx }, { mobile: rx }]; }
  const [items, total] = await Promise.all([User.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit), User.countDocuments(f)]);
  paginated(res, items.map((u) => u.toJSON()), { page, limit, total });
});
export const customerDetail = asyncHandler(async (req, res) => {
  const u = await User.findOne({ _id: req.valid.params.id, role: 'customer' });
  if (!u) throw ApiError.notFound('Customer not found');
  const [bookings, spent, recent] = await Promise.all([Booking.countDocuments({ customerId: u._id, paymentStatus: { $ne: 'unpaid' } }), sum(Booking, { customerId: u._id, bookingStatus: { $in: PAID } }, 'totalAmount'), Booking.find({ customerId: u._id }).sort({ createdAt: -1 }).limit(10).select('bookingNumber bookingStatus totalAmount checkIn hotelSnapshot.hotelName').lean()]);
  ok(res, { customer: u.toJSON(), stats: { bookings, totalSpent: spent }, recentBookings: recent });
});
export const setCustomerStatus = (status) => asyncHandler(async (req, res) => {
  const u = await User.findOne({ _id: req.valid.params.id, role: 'customer' });
  if (!u) throw ApiError.notFound('Customer not found');
  const before = u.status;
  u.status = status; u.statusReason = status === 'active' ? undefined : req.valid.body?.reason; if (status !== 'active') u.tokenVersion += 1;
  await u.save();
  if (status !== 'active') await revokeAllForUser(u._id, `admin_${status}`);
  await audit(req, { action: status === 'active' ? 'customer.unblock' : 'customer.block', entityType: 'User', entityId: u._id, before: { status: before }, after: { status }, summary: req.valid.body?.reason });
  ok(res, { id: u._id, status: u.status });
});

// ---------------------------------------------------------------- bookings
export const bookings = asyncHandler(async (req, res) => {
  const { page, limit, status, vendorId, hotelId, customerId, from, to, q, paymentStatus, cancellationRequests } = req.valid.query;
  const f = { ...(status && { bookingStatus: status }), ...(paymentStatus && { paymentStatus }), ...(vendorId && { vendorId }), ...(hotelId && { hotelId }), ...(customerId && { customerId }), ...(cancellationRequests && { 'cancellationRequest.status': 'requested' }) };
  if (from || to) f.checkIn = { ...(from && { $gte: parseDateOnly(from) }), ...(to && { $lte: parseDateOnly(to) }) };
  if (q) { const rx = { $regex: escapeRegex(q), $options: 'i' }; f.$or = [{ bookingNumber: rx }, { 'guestDetails.primary.name': rx }, { 'guestDetails.primary.email': rx }, { 'guestDetails.primary.mobile': rx }]; }
  const [items, total] = await Promise.all([Booking.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Booking.countDocuments(f)]);
  paginated(res, items.map((b) => ({ id: b._id, bookingNumber: b.bookingNumber, bookingStatus: b.bookingStatus, paymentStatus: b.paymentStatus, refundStatus: b.refundStatus, hotel: b.hotelSnapshot?.hotelName, vendor: b.hotelSnapshot?.vendorBusinessName, guest: b.guestDetails?.primary?.name, checkIn: b.checkIn, checkOut: b.checkOut, totalAmount: b.totalAmount, commission: b.commissionSnapshot?.amount, cancellationRequest: b.cancellationRequest?.status !== 'none' ? b.cancellationRequest?.status : undefined, createdAt: b.createdAt })), { page, limit, total });
});
export const bookingDetail = asyncHandler(async (req, res) => {
  const b = await Booking.findById(req.valid.params.id).lean();
  if (!b) throw ApiError.notFound('Booking not found');
  const [payments, refunds, commission, ledger, customer] = await Promise.all([Payment.find({ bookingId: b._id }).lean(), Refund.find({ bookingId: b._id }).lean(), Commission.findOne({ bookingId: b._id }).lean(), VendorLedger.find({ bookingId: b._id }).sort({ createdAt: 1 }).lean(), User.findById(b.customerId).select('name email mobile status').lean()]);
  ok(res, { booking: b, customer, payments, refunds, commission, ledger });
});
export const adminCancel = asyncHandler(async (req, res) => {
  const { reason, refundPercent, fullRefund } = req.valid.body;
  const r = await svc.cancelBooking(req.valid.params.id, { user: req.user, mode: 'admin' }, { reason, overridePercent: refundPercent, fullRefund });
  await audit(req, { action: 'booking.admin_cancel', entityType: 'Booking', entityId: r.booking._id, summary: reason, meta: { refundPercent, fullRefund } });
  ok(res, { bookingStatus: r.booking.bookingStatus, refundStatus: r.booking.refundStatus, refundAmount: r.booking.cancellationDetails?.refundAmount });
});
export const decideRequest = asyncHandler(async (req, res) => {
  const b = await svc.decideCancellationRequest(req.valid.params.id, req.user, req.valid.body);
  await audit(req, { action: req.valid.body.approve ? 'cancellation_request.approve' : 'cancellation_request.reject', entityType: 'Booking', entityId: b._id, summary: req.valid.body.note, meta: { refundPercent: req.valid.body.refundPercent } });
  ok(res, { bookingStatus: b.bookingStatus, cancellationRequest: b.cancellationRequest });
});
/** Goodwill / dispute refund on a paid booking outside the normal cancellation flow. */
export const manualRefund = asyncHandler(async (req, res) => {
  const b = await Booking.findById(req.valid.params.id);
  if (!b || b.paymentStatus === 'unpaid') throw ApiError.unprocessable('Only paid bookings can be refunded', 'NOT_PAID');
  const refund = await createRefund({ booking: b, amount: req.valid.body.amount, reason: req.valid.body.reason, type: 'admin_manual', initiatedBy: req.user._id });
  await audit(req, { action: 'refund.manual', entityType: 'Booking', entityId: b._id, summary: req.valid.body.reason, meta: { amount: refund.amount } });
  ok(res, await processRefund(refund._id));
});

// ---------------------------------------------------------------- payments & refunds
export const payments = asyncHandler(async (req, res) => {
  const { page, limit, status, bookingId } = req.valid.query;
  const f = { ...(status && { status }), ...(bookingId && { bookingId }) };
  const [items, total] = await Promise.all([Payment.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Payment.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});
export const refunds = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.valid.query;
  const f = { ...(status && { status }) };
  const [items, total] = await Promise.all([Refund.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Refund.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});
export const retryRefund = asyncHandler(async (req, res) => {
  const r = await processRefund(req.valid.params.id);
  await audit(req, { action: 'refund.retry', entityType: 'Refund', entityId: r._id, summary: r.status });
  ok(res, r);
});
export const reconcile = asyncHandler(async (req, res) => { const r = await reconcilePendingPayments({ olderThanMinutes: 0, force: true }); await audit(req, { action: 'payments.reconcile', entityType: 'Payment', summary: JSON.stringify(r) }); ok(res, r); });

// ---------------------------------------------------------------- payouts & vendor ledger
export const payoutList = asyncHandler(async (req, res) => {
  const { page, limit, status, vendorId } = req.valid.query;
  const f = { ...(status && { status }), ...(vendorId && { vendorId }) };
  const [items, total] = await Promise.all([Payout.find(f).populate('vendorId', 'businessName').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Payout.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});
export const payoutDetail = asyncHandler(async (req, res) => {
  const p = await Payout.findById(req.valid.params.id).populate('vendorId', 'businessName ownerName').lean();
  if (!p) throw ApiError.notFound('Payout not found');
  ok(res, { payout: p, ledger: await VendorLedger.find({ payoutId: p._id }).sort({ createdAt: 1 }).lean(), vendorBalances: await getBalances(p.vendorId._id) });
});
const payoutAction = (fn, action) => asyncHandler(async (req, res) => {
  const p = await fn(req.valid.params.id, req.user, req.valid.body);
  await audit(req, { action: `payout.${action}`, entityType: 'Payout', entityId: p._id, summary: p.paymentReference || p.rejectionReason || p.adminNote, meta: { amount: p.amount } });
  ok(res, p);
});
export const payoutApprove = payoutAction((id, admin, b) => payouts.approvePayout(id, admin, b?.adminNote), 'approve');
export const payoutReject = payoutAction((id, admin, b) => payouts.rejectPayout(id, admin, b.reason), 'reject');
export const payoutPaid = payoutAction((id, admin, b) => payouts.markPayoutPaid(id, admin, b), 'paid');
export const payoutFail = payoutAction((id, admin, b) => payouts.failPayout(id, admin, b.reason), 'fail');

export const vendorLedger = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query; const vendorId = (await Vendor.findById(req.valid.params.id).select('_id businessName'))?._id;
  if (!vendorId) throw ApiError.notFound('Vendor not found');
  const [items, total, balances] = await Promise.all([VendorLedger.find({ vendorId }).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(), VendorLedger.countDocuments({ vendorId }), getBalances(vendorId)]);
  res.status(200).json({ success: true, data: { balances, entries: items }, meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } });
});

// ---------------------------------------------------------------- reports
export const report = asyncHandler(async (req, res) => {
  const { type } = req.valid.params; const { from, to, format } = req.valid.query;
  const range = (field) => (from || to ? { [field]: { ...(from && { $gte: parseDateOnly(from) }), ...(to && { $lt: addDays(parseDateOnly(to), 1) }) } } : {});
  let rows; let columns;
  if (type === 'bookings') {
    const list = await Booking.find({ ...range('createdAt'), paymentStatus: { $ne: 'unpaid' } }).sort({ createdAt: 1 }).limit(50000).lean();
    rows = list.map((b) => ({ bookingNumber: b.bookingNumber, createdAt: b.createdAt, status: b.bookingStatus, hotel: b.hotelSnapshot?.hotelName, vendor: b.hotelSnapshot?.vendorBusinessName, checkIn: b.checkIn.toISOString().slice(0, 10), checkOut: b.checkOut.toISOString().slice(0, 10), nights: b.nights, rooms: b.roomQuantity, subtotal: b.subtotal, discount: b.discount, taxes: b.taxes, platformFee: b.platformFee, total: b.totalAmount, commission: b.commissionSnapshot?.amount, vendorNet: b.commissionSnapshot?.vendorNet, paymentStatus: b.paymentStatus, refundStatus: b.refundStatus }));
    columns = ['bookingNumber', 'createdAt', 'status', 'hotel', 'vendor', 'checkIn', 'checkOut', 'nights', 'rooms', 'subtotal', 'discount', 'taxes', 'platformFee', 'total', 'commission', 'vendorNet', 'paymentStatus', 'refundStatus'];
  } else if (type === 'revenue') {
    rows = await Booking.aggregate([{ $match: { ...range('createdAt'), bookingStatus: { $in: PAID } } }, { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, bookings: { $sum: 1 }, gross: { $sum: '$totalAmount' }, commission: { $sum: '$commissionSnapshot.amount' }, platformFees: { $sum: '$platformFee' } } }, { $sort: { _id: 1 } }, { $project: { _id: 0, date: '$_id', bookings: 1, gross: 1, commission: 1, platformFees: 1 } }]);
    columns = ['date', 'bookings', 'gross', 'commission', 'platformFees'];
  } else if (type === 'commission') {
    rows = await Commission.aggregate([{ $match: range('createdAt') }, { $group: { _id: '$vendorId', bookings: { $sum: 1 }, base: { $sum: '$base' }, commission: { $sum: '$amount' }, reversed: { $sum: '$reversedAmount' }, vendorNet: { $sum: '$vendorNet' } } }, { $lookup: { from: Vendor.collection.name, localField: '_id', foreignField: '_id', as: 'v' } }, { $project: { _id: 0, vendor: { $arrayElemAt: ['$v.businessName', 0] }, bookings: 1, base: 1, commission: 1, reversed: 1, netCommission: { $subtract: ['$commission', '$reversed'] }, vendorNet: 1 } }]);
    columns = ['vendor', 'bookings', 'base', 'commission', 'reversed', 'netCommission', 'vendorNet'];
  } else if (type === 'refunds') {
    rows = (await Refund.find(range('createdAt')).sort({ createdAt: 1 }).lean()).map((r) => ({ createdAt: r.createdAt, bookingId: r.bookingId, type: r.type, amount: r.amount, percent: r.refundPercent, status: r.status, gatewayRefundId: r.gatewayRefundId, reason: r.reason }));
    columns = ['createdAt', 'bookingId', 'type', 'amount', 'percent', 'status', 'gatewayRefundId', 'reason'];
  } else { // payouts
    rows = (await Payout.find(range('createdAt')).populate('vendorId', 'businessName').sort({ createdAt: 1 }).lean()).map((p) => ({ payoutNumber: p.payoutNumber, createdAt: p.createdAt, vendor: p.vendorId?.businessName, amount: p.amount, status: p.status, paidAt: p.paidAt, reference: p.paymentReference }));
    columns = ['payoutNumber', 'createdAt', 'vendor', 'amount', 'status', 'paidAt', 'reference'];
  }
  await audit(req, { action: 'report.export', entityType: 'Report', summary: `${type} ${format}`, meta: { from, to, rows: rows.length } });
  if (format === 'csv') return sendCsv(res, `${type}-report.csv`, toCsv(rows, columns.map((c) => ({ header: c, key: c }))));
  ok(res, { type, from, to, count: rows.length, rows });
});
