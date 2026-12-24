import { VendorLedger, Commission, Booking, Payout, Vendor } from '../../../models/index.js';
import { LEDGER_TYPE } from '../../../constants/index.js';
import { round2 } from '../../../utils/money.js';
import crypto from 'node:crypto';

/**
 * Marketplace accounting. The ledger is append-only; every balance is a SUM over entries - never a stored number.
 *   pendingSettlement : earned on confirmed stays, not yet payable
 *   availableBalance  : payable now (after check-out + settlement delay), minus funds held for payout requests
 *   paidOut           : already transferred to the vendor
 */
export async function creditBooking(booking, { session } = {}) {
  if (await Commission.exists({ bookingId: booking._id })) return false; // idempotent
  const cs = booking.commissionSnapshot;
  await Commission.create([{ bookingId: booking._id, vendorId: booking.vendorId, hotelId: booking.hotelId, percent: cs.percent, source: cs.source, base: cs.base, amount: cs.amount, vendorNet: cs.vendorNet }], { session });
  await VendorLedger.create([{ vendorId: booking.vendorId, type: LEDGER_TYPE.BOOKING_CREDIT, entryKey: `booking_credit:${booking._id}`, pendingDelta: cs.vendorNet, grossAmount: booking.totalAmount, commissionAmount: cs.amount, bookingId: booking._id, description: `Booking ${booking.bookingNumber}` }], { session });
  return true;
}

/** Cancellation: vendor keeps (100 - refund%) of the net (the cancellation fee), the refunded share is reversed. */
export async function onCancelled(booking, refundPercent, { session } = {}) {
  const commission = await Commission.findOne({ bookingId: booking._id }).session(session || null);
  if (!commission) return { reversed: 0, retained: 0 }; // never credited (e.g. vendor never accepted)
  const net = commission.vendorNet;
  const reversedNet = round2((net * refundPercent) / 100);
  const reversedComm = round2((commission.amount * refundPercent) / 100);
  const released = Boolean(booking.settlementReleasedAt);
  const entries = [];
  if (reversedNet > 0) entries.push({ type: LEDGER_TYPE.REFUND_REVERSAL, entryKey: `refund_reversal:${booking._id}`, ...(released ? { availableDelta: -reversedNet } : { pendingDelta: -reversedNet }), description: `Refund ${refundPercent}% for ${booking.bookingNumber}`, commissionAmount: -reversedComm });
  const retained = round2(net - reversedNet);
  if (!released) entries.push({ type: LEDGER_TYPE.BOOKING_RELEASE, entryKey: `booking_release:${booking._id}`, pendingDelta: -retained, availableDelta: retained, description: `Cancellation fee retained for ${booking.bookingNumber}` });
  if (entries.length) await VendorLedger.create(entries.map((e) => ({ vendorId: booking.vendorId, bookingId: booking._id, ...e })), { session, ordered: true });
  await Commission.updateOne({ _id: commission._id }, { $set: { reversedAmount: reversedComm, status: refundPercent >= 100 ? 'reversed' : refundPercent > 0 ? 'partially_reversed' : 'accrued' } }, { session });
  return { reversed: reversedNet, retained };
}

/** After check-out (+ settlement delay) the vendor's pending earnings become withdrawable. */
export async function releaseSettlement(booking, { session } = {}) {
  const commission = await Commission.findOne({ bookingId: booking._id }).session(session || null);
  if (!commission) return false;
  try {
    await VendorLedger.create([{ vendorId: booking.vendorId, bookingId: booking._id, type: LEDGER_TYPE.BOOKING_RELEASE, entryKey: `booking_release:${booking._id}`, pendingDelta: -commission.vendorNet, availableDelta: commission.vendorNet, description: `Settlement released for ${booking.bookingNumber}` }], { session });
  } catch (e) { if (e.code === 11000) return false; throw e; }
  return true;
}

export async function getBalances(vendorId, bookingFilter = {}) {
  const { hotelIds, ...ledgerFilter } = bookingFilter;
  const [a] = await VendorLedger.aggregate([
    { $match: { vendorId, ...ledgerFilter } },
    ...ledgerHotelScopeStages(hotelIds),
    { $group: { _id: null, pending: { $sum: '$pendingDelta' }, available: { $sum: '$availableDelta' }, paid: { $sum: '$paidDelta' }, gross: { $sum: { $cond: [{ $eq: ['$type', 'booking_credit'] }, '$grossAmount', 0] } }, commission: { $sum: '$commissionAmount' } } },
  ]);
  const inFlight = Object.keys(bookingFilter).length
    ? []
    : await Payout.aggregate([{ $match: { vendorId, status: { $in: ['requested', 'approved'] } } }, { $group: { _id: null, amount: { $sum: '$amount' } } }]);
  const pendingSettlement = round2(a?.pending || 0); const availableBalance = round2(a?.available || 0); const paidOut = round2(a?.paid || 0); const payoutsInProcess = round2(inFlight[0]?.amount || 0);
  return {
    pendingSettlement, availableBalance, paidOut, payoutsInProcess,
    totalNetEarnings: round2(pendingSettlement + availableBalance + payoutsInProcess + paidOut),
    grossBookingValue: round2(a?.gross || 0), platformCommission: round2(a?.commission || 0),
  };
}

export function ledgerHotelScopeStages(hotelIds) {
  if (!hotelIds) return [];
  return [
    { $lookup: { from: Booking.collection.name, localField: 'bookingId', foreignField: '_id', as: 'booking' } },
    { $unwind: '$booking' },
    { $match: { 'booking.hotelId': { $in: hotelIds } } },
  ];
}

/** Serialises balance-changing operations per vendor (payout requests) with an expiring lock on the vendor document. */
export async function withVendorLock(vendorId, fn) {
  const token = crypto.randomUUID();
  for (let i = 0; i < 40; i += 1) {
    const got = await Vendor.findOneAndUpdate({ _id: vendorId, $or: [{ 'balanceLock.until': null }, { 'balanceLock.until': { $lt: new Date() } }, { balanceLock: null }] }, { $set: { balanceLock: { token, until: new Date(Date.now() + 15_000) } } }, { projection: { _id: 1 } });
    if (got) {
      try { return await fn(); } finally { await Vendor.updateOne({ _id: vendorId, 'balanceLock.token': token }, { $unset: { balanceLock: 1 } }); }
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('Could not acquire vendor lock');
}
export { Booking };
