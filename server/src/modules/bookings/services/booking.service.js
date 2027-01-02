import { Booking, Hotel, Room, Vendor, Payment, User, Refund } from '../../../models/index.js';
import { nextSequence } from '../../../models/Counter.js';
import { runInTransaction } from '../../../config/db.js';
import ApiError from '../../../utils/ApiError.js';
import { randomCode } from '../../../utils/crypto.js';
import { round2 } from '../../../utils/money.js';
import { eachNight, nightsBetween, todayIST, istInstant, addDays } from '../../../utils/dates.js';
import { BOOKING_STATUS as S, BOOKING_TRANSITIONS, PAYMENT_STATUS } from '../../../constants/index.js';
import { getSettings } from '../../../services/settingsService.js';
import { checkAvailability, holdInventory, releaseHold, commitHold, releaseBooked } from '../../inventory/services/inventory.service.js';
import { parseStay, roomFits, findPublicHotel } from '../../hotels/services/hotel.service.js';
import { computeQuote, commissionFor } from './pricing.service.js';
import { evaluateCoupon, reserveCoupon, releaseCoupon, markCouponApplied } from '../../coupons/services/coupon.service.js';
import { computeRefund, hasCheckInPassed, standardPolicy } from './cancellation.service.js';
import * as ledger from '../../payouts/services/ledger.service.js';
import { createRefund, processRefund } from '../../payments/services/refund.service.js';
import { notify, notifyAdmins, notifyVendorOwner } from '../../notifications/services/notification.service.js';
import { emitToVendor } from '../../../sockets/index.js';
import { bookingConfirmedEmail, bookingPendingVendorEmail, bookingCancelledEmail, vendorNewBookingEmail } from '../../../templates/email.js';
import { audit } from '../../audit/services/audit.service.js';
import logger from '../../../config/logger.js';
import { normalizeRoomGuestParty, roomGuestPartyIssues } from '../../../utils/roomGuests.js';

const nightsOf = (b) => eachNight(b.checkIn, b.checkOut);
const ACTIVE_FOR_FIRST_COUPON = [S.FAILED, S.EXPIRED];

// ------------------------------------------------------------------ state machine
export function assertTransition(from, to) {
  if (!(BOOKING_TRANSITIONS[from] || []).includes(to)) throw ApiError.conflict(`Illegal booking transition ${from} -> ${to}`, 'ILLEGAL_TRANSITION');
}
/** The ONLY way a booking's status changes: validated against the table and applied with a conditional update (compare-and-set). */
export async function transition(id, from, to, set = {}, { by, reason, session } = {}) {
  assertTransition(from, to);
  const doc = await Booking.findOneAndUpdate(
    { _id: id, bookingStatus: from },
    { $set: { bookingStatus: to, ...set }, $push: { statusHistory: { from, to, at: new Date(), byUserId: by?._id, byRole: by?.role, reason } } },
    { returnDocument: 'after', session });
  if (!doc) throw ApiError.conflict('Booking was changed by another request. Please reload.', 'STATE_CONFLICT');
  return doc;
}

// ------------------------------------------------------------------ quoting
export async function buildQuote(user, input) {
  const settings = await getSettings();
  const hotel = await findPublicHotel(input.hotelId);
  const room = await Room.findOne({ _id: input.roomId, hotelId: hotel._id, active: true, deletedAt: null }).lean();
  if (!room) throw ApiError.notFound('Room not found', 'ROOM_NOT_FOUND');
  const stay = await parseStay(input);
  if (!stay) throw ApiError.badRequest('checkIn and checkOut are required', 'INVALID_DATES');
  const partyIssues = roomGuestPartyIssues(input);
  if (partyIssues.length) throw ApiError.badRequest(partyIssues[0].message, 'INVALID_GUEST_PARTY', { issues: partyIssues });
  const party = normalizeRoomGuestParty(input);
  const { rooms: qty, adults, children, roomGuests } = party;
  const maxRooms = Math.min(2, settings.maxRoomsPerBooking || 2);
  if (qty > maxRooms) throw ApiError.badRequest(`You can book at most ${maxRooms} rooms at a time`, 'TOO_MANY_ROOMS');
  if (!roomFits(room, party)) throw ApiError.unprocessable('This room type cannot accommodate the guests assigned to each room. Choose a room with more capacity.', 'CAPACITY_EXCEEDED');
  const nights = eachNight(stay.ci, stay.co);
  const avail = await checkAvailability(room._id, nights, qty);
  if (!avail.available) throw ApiError.conflict('The selected room is not available for all of your dates', 'ROOM_UNAVAILABLE', { soldOutDates: avail.soldOutDates.map((d) => d.toISOString().slice(0, 10)) });
  const rows = nights.map((n) => avail.rows.find((r) => r.date.getTime() === n.getTime()));
  if (rows.some((r) => r.minNights > nights.length)) throw ApiError.unprocessable(`This room requires a minimum stay of ${Math.max(...rows.map((r) => r.minNights))} nights`, 'MIN_STAY');
  const vendor = await Vendor.findById(hotel.vendorId).lean();
  const { percent, source } = commissionFor(vendor, settings);

  let couponInfo = null; let discount = 0; let fundedBy = 'platform';
  const subtotalPreview = computeQuote({ rows, qty, adults, children, room, settings, commissionPercent: percent, commissionSource: source }).subtotal;
  if (input.couponCode) {
    const ev = await evaluateCoupon({ code: input.couponCode, userId: user._id, hotel, nights, subtotal: subtotalPreview });
    couponInfo = ev.coupon; discount = ev.discount; fundedBy = ev.coupon.fundedBy;
  }
  const quote = computeQuote({ rows, qty, adults, children, room, settings, discount, couponFundedBy: fundedBy, commissionPercent: percent, commissionSource: source });
  return { settings, hotel, room, vendor, stay, nights, qty, adults, children, roomGuests, quote, coupon: couponInfo, rows };
}

export const publicQuote = (ctx) => {
  const { quote: q, hotel, room, stay, coupon } = ctx;
  return {
    hotelId: hotel._id, hotelName: hotel.hotelName, roomId: room._id, roomName: room.roomName, checkIn: stay.ci.toISOString().slice(0, 10), checkOut: stay.co.toISOString().slice(0, 10),
    nights: q.nights, rooms: ctx.qty, adults: ctx.adults, children: ctx.children, roomGuests: ctx.roomGuests, currency: 'INR',
    nightly: q.nightly.map((n) => ({ date: n.date.toISOString().slice(0, 10), price: n.price, extraGuestCharge: n.extraGuestCharge })),
    roomCharges: q.roomCharges, extraGuests: q.extraGuests, extraGuestCharges: q.extraGuestCharges, subtotal: q.subtotal, discount: q.discount,
    coupon: coupon ? { code: coupon.code, title: coupon.title, discountAmount: q.discount } : null, taxes: q.taxes, platformFee: q.platformFee, totalAmount: q.totalAmount,
    cancellationPolicy: standardPolicy(room.cancellationPolicy?.rules ? room.cancellationPolicy : hotel.cancellationPolicy), holdMinutes: ctx.settings.holdMinutes,
  };
};

// ------------------------------------------------------------------ creating a booking (hold)
const newBookingNumber = () => `HUW-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${randomCode(5)}`;

export async function createBooking(user, input, idempotencyKey) {
  const settings = await getSettings();
  if (settings.requireVerifiedContactToBook && !user.emailVerified && !user.mobileVerified) throw ApiError.forbidden('Verify your mobile number or email before booking', 'UNVERIFIED_ACCOUNT');
  if (idempotencyKey) {
    const prior = await Booking.findOne({ customerId: user._id, idempotencyKey });
    if (prior && [S.FAILED, S.EXPIRED].includes(prior.bookingStatus)) {
      await Booking.updateOne(
        { _id: prior._id, customerId: user._id, idempotencyKey, bookingStatus: { $in: [S.FAILED, S.EXPIRED] } },
        { $unset: { idempotencyKey: 1 } },
      );
      const current = await Booking.findOne({ customerId: user._id, idempotencyKey });
      if (current) return { booking: current, duplicate: true };
    } else if (prior) {
      return { booking: prior, duplicate: true };
    }
  }
  const ctx = await buildQuote(user, input);
  const { hotel, room, vendor, quote, nights, qty, roomGuests } = ctx;
  const policy = standardPolicy(room.cancellationPolicy?.rules?.length ? room.cancellationPolicy : hotel.cancellationPolicy);
  const guestsIn = input.guests || [];
  if (guestsIn.length > ctx.adults + ctx.children) throw ApiError.badRequest('More guest names than guests', 'INVALID_GUESTS');
  const doc = {
    customerId: user._id, vendorId: hotel.vendorId, hotelId: hotel._id, roomId: room._id, checkIn: ctx.stay.ci, checkOut: ctx.stay.co, nights: nights.length, roomQuantity: qty, adults: ctx.adults, children: ctx.children, roomGuests,
    guestDetails: { primary: input.primaryGuest || { name: user.name, email: user.email, mobile: user.mobile }, guests: guestsIn, specialRequests: input.specialRequests, arrivalTime: input.arrivalTime },
    hotelSnapshot: { hotelName: hotel.hotelName, slug: hotel.slug, address: hotel.address, city: hotel.city, state: hotel.state, checkInTime: hotel.checkInTime, checkOutTime: hotel.checkOutTime, vendorBusinessName: vendor.businessName, vendorGSTIN: vendor.GSTIN, image: hotel.images?.[0]?.url },
    priceSnapshot: { roomName: room.roomName, mealPlan: room.mealPlan, bedType: room.bedType, currency: 'INR', nightly: quote.nightly, roomCharges: quote.roomCharges, extraGuestCharges: quote.extraGuestCharges, extraGuests: quote.extraGuests },
    taxSnapshot: quote.tax,
    couponSnapshot: ctx.coupon ? { couponId: ctx.coupon._id, code: ctx.coupon.code, discountType: ctx.coupon.discountType, value: ctx.coupon.value, maxDiscount: ctx.coupon.maxDiscount, fundedBy: ctx.coupon.fundedBy, discountAmount: quote.discount } : undefined,
    commissionSnapshot: quote.commission,
    cancellationPolicySnapshot: { type: policy.type, rules: policy.rules, description: policy.description, oneNightFee: policy.oneNightFee, checkInTime: hotel.checkInTime },
    subtotal: quote.subtotal, discount: quote.discount, taxes: quote.taxes, platformFee: quote.platformFee, totalAmount: quote.totalAmount,
    paymentStatus: PAYMENT_STATUS.UNPAID, bookingStatus: S.PAYMENT_PENDING, inventoryState: 'held', holdExpiresAt: new Date(Date.now() + settings.holdMinutes * 60_000), idempotencyKey: idempotencyKey || undefined,
    vendorApproval: { required: !hotel.instantBooking },
    statusHistory: [{ from: null, to: S.PAYMENT_PENDING, at: new Date(), byUserId: user._id, byRole: 'customer', reason: 'booking created' }],
  };

  let held = false; let couponReserved = false; let booking = null; let created = null; // `created` = row inserted inside the callback (needed for standalone rollback)
  try {
    for (let attempt = 0; attempt < 4 && !booking; attempt += 1) {
      try {
        booking = await runInTransaction(async (session) => {
          held = false; couponReserved = false; created = null;
          await holdInventory(room._id, nights, qty, { session }); held = true;
          const [b] = await Booking.create([{ ...doc, bookingNumber: newBookingNumber() }], { session }); created = b;
          if (ctx.coupon) { await reserveCoupon({ coupon: ctx.coupon, userId: user._id, bookingId: b._id, discount: quote.discount, session }); couponReserved = true; }
          return b;
        });
      } catch (e) {
        if (!(e.code === 11000 || e.errorLabelSet)) throw e;
        if (String(e.message).includes('idempotencyKey') || e.keyPattern?.idempotencyKey) { // same key raced in parallel: return the winner
          const prior = await Booking.findOne({ customerId: user._id, idempotencyKey });
          if (prior) { await rollbackStandalone(held, couponReserved, room, nights, qty, created); return { booking: prior, duplicate: true }; }
        }
        if (!(e.keyPattern?.bookingNumber || String(e.message).includes('bookingNumber'))) throw e;
        await rollbackStandalone(held, couponReserved, room, nights, qty, created);
      }
    }
    if (!booking) throw ApiError.conflict('Could not create booking, please retry', 'BOOKING_RETRY');
  } catch (e) {
    await rollbackStandalone(held, couponReserved, room, nights, qty, booking || created);
    throw e;
  }
  return { booking, duplicate: false, quote: publicQuote(ctx) };
}

async function rollbackStandalone(held, couponReserved, room, nights, qty, booking) {
  const { dbState } = await import('../../../config/db.js');
  if (dbState.supportsTransactions) return; // the aborted transaction already undid everything
  try {
    if (held) await releaseHold(room._id, nights, qty);
    if (booking) { await Booking.deleteOne({ _id: booking._id, bookingStatus: S.PAYMENT_PENDING }); if (couponReserved) await releaseCoupon(booking._id); }
  } catch (err) { logger.error('standalone rollback failed', err.message); }
}

// ------------------------------------------------------------------ payment succeeded -> confirm
async function finalizeConfirmed(b, session) {
  const year = new Date().getUTCFullYear();
  const seq = await nextSequence(`invoice:${year}`, session);
  const invoice = { number: `HUW-INV-${year}-${String(seq).padStart(6, '0')}`, issuedAt: new Date() };
  await Booking.updateOne({ _id: b._id }, { $set: { invoice, confirmedAt: new Date() } }, { session });
  await ledger.creditBooking(b, { session });
  return invoice;
}

/** Idempotent. Called by BOTH the verify endpoint and the webhook; whichever arrives first wins, the other is a no-op. */
export async function confirmPaid(bookingId, payment) {
  let b = await Booking.findById(bookingId);
  if (!b) throw ApiError.notFound('Booking not found');
  const paidStates = [S.CONFIRMED, S.PENDING, S.COMPLETED, S.CANCELLED, S.REFUND_PENDING, S.REFUNDED];
  if (paidStates.includes(b.bookingStatus) && b.paymentStatus !== PAYMENT_STATUS.UNPAID) return { booking: b, already: true };

  if (b.bookingStatus === S.EXPIRED || b.bookingStatus === S.FAILED) return lateCapture(b, payment);
  if (b.bookingStatus !== S.PAYMENT_PENDING) throw ApiError.conflict(`Cannot confirm a ${b.bookingStatus} booking`, 'ILLEGAL_TRANSITION');
  try {
    b = await runInTransaction(async (session) => {
      const hotel = await Hotel.findById(b.hotelId).select('instantBooking').session(session);
      const target = hotel.instantBooking ? S.CONFIRMED : S.PENDING;
      // Claim first: only ONE concurrent caller (verify endpoint / webhook / reconciliation) can win this compare-and-set,
      // so the inventory is committed exactly once even without transactions.
      const nb = await transition(b._id, S.PAYMENT_PENDING, target, { paymentStatus: PAYMENT_STATUS.PAID, inventoryState: 'booked', holdExpiresAt: null }, { reason: 'payment verified', session });
      await commitHold(b.roomId, nightsOf(b), b.roomQuantity, { session });
      await markCouponApplied(b._id, { session });
      if (target === S.CONFIRMED) await finalizeConfirmed(nb, session);
      return nb;
    });
  } catch (e) {
    const fresh = await Booking.findById(bookingId); // lost the race to another verifier (or a transient failure)?
    if (fresh && fresh.paymentStatus === PAYMENT_STATUS.PAID) return { booking: fresh, already: true };
    if (!(e.isOperational || e.errorLabelSet)) logger.error('confirmPaid failed', bookingId, e.message);
    if (fresh && [S.EXPIRED, S.FAILED].includes(fresh.bookingStatus)) return lateCapture(fresh, payment);
    throw e;
  }
  await afterPaid(await Booking.findById(b._id));
  return { booking: await Booking.findById(b._id), already: false };
}

async function afterPaid(b) {
  const vendor = await Vendor.findById(b.vendorId);
  if (b.bookingStatus === S.CONFIRMED) {
    await notify(b.customerId, { type: 'booking_confirmed', title: 'Booking confirmed', message: `${b.hotelSnapshot.hotelName}: ${b.bookingNumber} is confirmed.`, data: { bookingId: b._id }, email: (u) => bookingConfirmedEmail({ name: u.name, b }) });
  } else {
    await notify(b.customerId, { type: 'booking_awaiting_vendor', title: 'Payment received', message: `Awaiting confirmation from ${b.hotelSnapshot.hotelName}.`, data: { bookingId: b._id }, email: (u) => bookingPendingVendorEmail({ name: u.name, b }) });
  }
  if (vendor) {
    await notifyVendorOwner(vendor, { type: 'new_booking', title: b.bookingStatus === S.PENDING ? 'Booking needs your confirmation' : 'New booking', message: `${b.bookingNumber}: ${b.roomQuantity} x ${b.priceSnapshot.roomName}`, data: { bookingId: b._id }, email: (u) => vendorNewBookingEmail({ name: u.name, b }) });
    emitToVendor(String(vendor._id), 'booking:new', { bookingId: b._id, bookingNumber: b.bookingNumber });
  }
}

/** Money arrived after the hold expired (or the booking failed). Re-take the rooms if still free, otherwise refund in full automatically. */
async function lateCapture(b, payment) {
  const was = b.bookingStatus;
  let claimed = false;
  try {
    const nb = await runInTransaction(async (session) => {
      claimed = false;
      const hotel = await Hotel.findById(b.hotelId).select('instantBooking').session(session);
      const target = hotel.instantBooking ? S.CONFIRMED : S.PENDING;
      const x = await transition(b._id, was, target, { paymentStatus: PAYMENT_STATUS.PAID, inventoryState: 'booked', holdExpiresAt: null }, { reason: 'late payment, re-acquiring inventory', session }); claimed = true;
      await holdInventory(b.roomId, nightsOf(b), b.roomQuantity, { session });
      await commitHold(b.roomId, nightsOf(b), b.roomQuantity, { session });
      if (target === S.CONFIRMED) await finalizeConfirmed(x, session);
      return x;
    });
    await afterPaid(await Booking.findById(nb._id));
    return { booking: await Booking.findById(b._id), already: false, late: 'reacquired' };
  } catch (e) {
    if (claimed) { // standalone server: undo our own claim (a transaction would have rolled it back already)
      await Booking.updateOne({ _id: b._id, paymentStatus: PAYMENT_STATUS.PAID, inventoryState: 'booked', confirmedAt: null }, { $set: { bookingStatus: was, paymentStatus: PAYMENT_STATUS.UNPAID, inventoryState: 'released' }, $push: { statusHistory: { from: null, to: was, at: new Date(), reason: 'late payment claim reverted (rooms unavailable)' } } });
    }
    if (e.code !== 'ROOM_UNAVAILABLE' && e.code !== 'ILLEGAL_TRANSITION' && e.code !== 'STATE_CONFLICT') throw e;
    const fresh = await Booking.findById(b._id);
    if (fresh.paymentStatus === PAYMENT_STATUS.PAID && [S.CONFIRMED, S.PENDING].includes(fresh.bookingStatus)) return { booking: fresh, already: true }; // another request completed it
    const refund = await createRefund({ booking: b, payment, amount: b.totalAmount, percent: 100, reason: 'Payment received after the booking hold expired and rooms were no longer available', type: 'late_payment_no_inventory' });
    await Booking.updateOne({ _id: b._id }, { $set: { paymentStatus: PAYMENT_STATUS.PAID, refundStatus: 'pending' } });
    if (fresh.bookingStatus === S.EXPIRED) await transition(b._id, S.EXPIRED, S.REFUND_PENDING, {}, { reason: 'late payment auto-refund' }).catch(() => {});
    await processRefund(refund._id);
    await notify(b.customerId, { type: 'late_payment_refund', title: 'Payment refunded', message: `Your payment for ${b.bookingNumber} arrived after the hold expired. It is being refunded in full.`, data: { bookingId: b._id } });
    return { booking: await Booking.findById(b._id), already: false, late: 'refunded' };
  }
}

// ------------------------------------------------------------------ cancellation
export async function previewCancellation(b, { now = new Date() } = {}) {
  if (![S.CONFIRMED, S.PENDING].includes(b.bookingStatus)) return { cancellable: false, reason: `A ${b.bookingStatus} booking cannot be cancelled` };
  if (hasCheckInPassed(b, now)) return { cancellable: false, reason: 'Check-in time has passed. Use a cancellation request.', canRequest: true };
  const c = computeRefund(b, { now });
  return { cancellable: true, hoursBeforeCheckIn: c.hoursBeforeCheckIn, refundPercent: c.refundPercent, refundAmount: c.refundAmount, penaltyAmount: c.penaltyAmount, policy: b.cancellationPolicySnapshot };
}

/**
 * Cancels a booking. actor.mode: 'customer' (policy applies) | 'vendor' (hotel's fault: 100% incl. fee) | 'admin' (optional % override).
 * Unpaid checkouts are simply released (payment_pending -> failed).
 */
export async function cancelBooking(bookingId, actor, { reason, overridePercent, fullRefund = false, noShow = false } = {}) {
  const b0 = await Booking.findById(bookingId);
  if (!b0) throw ApiError.notFound('Booking not found');
  const by = actor.user; const mode = actor.mode;
  const cancellationReason = typeof reason === 'string' ? reason.trim() : '';
  if (mode === 'vendor' && !noShow && cancellationReason.length < 3) {
    throw ApiError.badRequest('A reason is required to reject or cancel a booking', 'VENDOR_CANCELLATION_REASON_REQUIRED');
  }

  if (b0.bookingStatus === S.PAYMENT_PENDING) {
    await runInTransaction(async (session) => {
      await transition(b0._id, S.PAYMENT_PENDING, S.FAILED, { inventoryState: 'released', holdExpiresAt: null, cancellationReason: cancellationReason || 'Checkout abandoned' }, { by, reason: cancellationReason || 'checkout cancelled', session });
      await releaseHold(b0.roomId, nightsOf(b0), b0.roomQuantity, { session });
      await releaseCoupon(b0._id, { session });
    });
    return { booking: await Booking.findById(b0._id), refund: null };
  }
  if (![S.CONFIRMED, S.PENDING].includes(b0.bookingStatus)) throw ApiError.conflict(`A ${b0.bookingStatus} booking cannot be cancelled`, 'ILLEGAL_TRANSITION');
  const now = new Date();
  if (mode === 'customer' && hasCheckInPassed(b0, now)) throw ApiError.conflict('Check-in time has passed; please submit a cancellation request instead', 'CHECKIN_PASSED');
  const full = mode === 'vendor' || fullRefund;
  // A no-show is marked by the hotel, but it is the guest's fault, so it never counts as a hotel cancellation.
  const calc = computeRefund(b0, noShow ? { now, noShow } : { now, fullRefund: full, overridePercent });

  const result = await runInTransaction(async (session) => {
    const nb = await transition(b0._id, b0.bookingStatus, S.CANCELLED, {
      cancellationReason, noShow, inventoryState: 'released',
      cancellationDetails: { cancelledBy: by._id, cancelledByRole: by.role, cancelledAt: now, hoursBeforeCheckIn: calc.hoursBeforeCheckIn, refundPercent: calc.refundPercent, refundAmount: calc.refundAmount, penaltyAmount: calc.penaltyAmount },
    }, { by, reason: cancellationReason, session });
    const releasable = nightsOf(b0).filter((n) => n >= todayIST()); // past nights of a no-show cannot be resold
    await releaseBooked(b0.roomId, releasable, b0.roomQuantity, { session });
    await ledger.onCancelled(nb, calc.refundPercent, { session });
    let refund = null; let out = nb;
    if (calc.refundAmount > 0) {
      refund = await createRefund({ booking: nb, amount: calc.refundAmount, percent: calc.refundPercent, reason: cancellationReason || `Cancelled by ${mode}`, type: noShow ? 'cancellation' : mode === 'vendor' ? 'vendor_rejected' : mode === 'admin' ? 'admin_manual' : 'cancellation', initiatedBy: by._id, session });
      out = await transition(nb._id, S.CANCELLED, S.REFUND_PENDING, { refundStatus: 'pending' }, { by, reason: 'refund initiated', session });
    }
    return { booking: out, refund };
  });
  if (result.refund) await processRefund(result.refund._id).catch((e) => logger.error('refund processing', e.message));
  const final = await Booking.findById(b0._id);
  await notify(final.customerId, { type: 'booking_cancelled', title: 'Booking cancelled', message: `${final.bookingNumber} was cancelled. Refund: ₹${calc.refundAmount}.`, data: { bookingId: final._id }, email: (u) => bookingCancelledEmail({ name: u.name, b: final }) });
  const vendor = await Vendor.findById(final.vendorId);
  if (vendor && mode !== 'vendor') await notifyVendorOwner(vendor, { type: 'booking_cancelled', title: 'Booking cancelled', message: `${final.bookingNumber} was cancelled`, data: { bookingId: final._id } });
  if (vendor && mode === 'vendor' && !noShow) {
    const updatedVendor = await Vendor.findByIdAndUpdate(vendor._id, { $inc: { vendorCancellationCount: 1 } }, { returnDocument: 'after' });
    const settings = await getSettings();
    if (updatedVendor.vendorCancellationCount >= settings.vendorCancellationFlagThreshold) {
      const flaggedVendor = await Vendor.findOneAndUpdate(
        { _id: vendor._id, vendorCancellationFlaggedAt: { $exists: false } },
        { $set: { vendorCancellationFlaggedAt: new Date() } },
        { returnDocument: 'after' },
      );
      if (flaggedVendor) {
        await notifyAdmins({
          type: 'vendor_cancellation_threshold',
          title: 'Vendor cancellation threshold reached',
          message: `${vendor.businessName} has cancelled or rejected ${updatedVendor.vendorCancellationCount} bookings.`,
          data: { vendorId: vendor._id, cancellationCount: updatedVendor.vendorCancellationCount, threshold: settings.vendorCancellationFlagThreshold },
        });
      }
    }
  }
  return { booking: final, refund: result.refund, calc };
}

export async function requestCancellation(b, userId, reason) {
  if (![S.CONFIRMED, S.PENDING].includes(b.bookingStatus)) throw ApiError.conflict('Only active bookings can have a cancellation request', 'ILLEGAL_TRANSITION');
  if (b.cancellationRequest?.status === 'requested') throw ApiError.conflict('A cancellation request is already open', 'REQUEST_EXISTS');
  const nb = await Booking.findOneAndUpdate({ _id: b._id, bookingStatus: b.bookingStatus, 'cancellationRequest.status': { $ne: 'requested' } }, { $set: { cancellationRequest: { status: 'requested', reason, requestedAt: new Date() } } }, { returnDocument: 'after' });
  if (!nb) throw ApiError.conflict('Could not record the request', 'STATE_CONFLICT');
  const vendor = await Vendor.findById(b.vendorId);
  if (vendor) await notifyVendorOwner(vendor, { type: 'cancellation_requested', title: 'Cancellation request', message: `${b.bookingNumber}: ${reason}`, data: { bookingId: b._id } });
  const { notifyAdmins } = await import('../../notifications/services/notification.service.js');
  await notifyAdmins({ type: 'cancellation_requested', title: 'Cancellation request', message: `${b.bookingNumber}: ${reason}`, data: { bookingId: b._id } });
  return nb;
}

export async function decideCancellationRequest(bookingId, admin, { approve, refundPercent, note }) {
  const b = await Booking.findById(bookingId);
  if (!b || b.cancellationRequest?.status !== 'requested') throw ApiError.conflict('No open cancellation request', 'NO_REQUEST');
  await Booking.updateOne({ _id: b._id }, { $set: { 'cancellationRequest.status': approve ? 'approved' : 'rejected', 'cancellationRequest.decidedBy': admin._id, 'cancellationRequest.decidedAt': new Date(), 'cancellationRequest.refundPercent': approve ? refundPercent : undefined, 'cancellationRequest.note': note } });
  if (!approve) { await notify(b.customerId, { type: 'cancellation_rejected', title: 'Cancellation request declined', message: note || 'Your request could not be approved.', data: { bookingId: b._id } }); return Booking.findById(b._id); }
  const r = await cancelBooking(b._id, { user: admin, mode: 'admin' }, { reason: `Approved cancellation request: ${b.cancellationRequest.reason}`, overridePercent: refundPercent });
  return r.booking;
}

// ------------------------------------------------------------------ vendor operations
export async function vendorDecide(b, vendorUser, accept, reason) {
  if (b.bookingStatus !== S.PENDING) throw ApiError.conflict('Only bookings awaiting confirmation can be accepted or rejected', 'ILLEGAL_TRANSITION');
  if (!accept) return cancelBooking(b._id, { user: vendorUser, mode: 'vendor' }, { reason, fullRefund: true });
  await runInTransaction(async (session) => {
    const nb = await transition(b._id, S.PENDING, S.CONFIRMED, { 'vendorApproval.decidedAt': new Date(), 'vendorApproval.decidedBy': vendorUser._id }, { by: vendorUser, reason: 'accepted by hotel', session });
    await finalizeConfirmed(nb, session);
  });
  const nb = await Booking.findById(b._id);
  await notify(nb.customerId, { type: 'booking_confirmed', title: 'Booking confirmed', message: `${nb.hotelSnapshot.hotelName} confirmed your booking ${nb.bookingNumber}.`, data: { bookingId: nb._id }, email: (u) => bookingConfirmedEmail({ name: u.name, b: nb }) });
  return { booking: nb };
}
export async function checkInGuest(b, vendorUser) {
  if (b.bookingStatus !== S.CONFIRMED) throw ApiError.conflict('Only confirmed bookings can be checked in', 'ILLEGAL_TRANSITION');
  if (b.checkedInAt) throw ApiError.conflict('Already checked in', 'ALREADY_CHECKED_IN');
  if (istInstant(b.checkIn, '00:00') > new Date()) throw ApiError.conflict('Check-in opens on the arrival date', 'TOO_EARLY');
  const nb = await Booking.findOneAndUpdate({ _id: b._id, bookingStatus: S.CONFIRMED, checkedInAt: null }, { $set: { checkedInAt: new Date() }, $push: { statusHistory: { from: S.CONFIRMED, to: S.CONFIRMED, at: new Date(), byUserId: vendorUser._id, byRole: 'vendor', reason: 'guest checked in' } } }, { returnDocument: 'after' });
  if (!nb) throw ApiError.conflict('Booking changed', 'STATE_CONFLICT');
  return nb;
}
export async function checkOutGuest(b, vendorUser) {
  if (b.bookingStatus !== S.CONFIRMED || !b.checkedInAt) throw ApiError.conflict('Guest must be checked in before check-out', 'NOT_CHECKED_IN');
  const nb = await transition(b._id, S.CONFIRMED, S.COMPLETED, { checkedOutAt: new Date(), completedAt: new Date() }, { by: vendorUser, reason: 'guest checked out' });
  const s = await getSettings();
  if (s.settlementDelayDays === 0) { await ledger.releaseSettlement(nb); await Booking.updateOne({ _id: nb._id }, { $set: { settlementReleasedAt: new Date() } }); }
  return nb;
}
export async function markNoShow(b, vendorUser) {
  if (b.bookingStatus !== S.CONFIRMED || b.checkedInAt) throw ApiError.conflict('Only confirmed, not-yet-arrived bookings can be marked no-show', 'ILLEGAL_TRANSITION');
  if (!hasCheckInPassed(b)) throw ApiError.conflict('A booking can be marked no-show only after the check-in time', 'TOO_EARLY');
  return cancelBooking(b._id, { user: vendorUser, mode: 'vendor' }, { reason: 'No-show', noShow: true });
}

// ------------------------------------------------------------------ jobs
/** Releases unpaid holds whose time ran out (inventory + coupon go back). Safe to run concurrently. */
export async function expireHolds({ limit = 200, now = new Date() } = {}) {
  const due = await Booking.find({ bookingStatus: S.PAYMENT_PENDING, holdExpiresAt: { $lte: now } }).select('_id roomId checkIn checkOut roomQuantity').limit(limit).lean();
  let expired = 0;
  for (const b of due) {
    try {
      await runInTransaction(async (session) => {
        await transition(b._id, S.PAYMENT_PENDING, S.EXPIRED, { inventoryState: 'released' }, { reason: 'hold expired', session });
        await releaseHold(b.roomId, nightsOf(b), b.roomQuantity, { session });
        await releaseCoupon(b._id, { session });
      });
      expired += 1;
    } catch (e) { if (e.code !== 'STATE_CONFLICT') logger.error('expireHolds', b._id, e.message); }
  }
  return { checked: due.length, expired };
}
export async function autoCompleteStays({ now = new Date() } = {}) {
  const today = todayIST(now);
  const list = await Booking.find({ bookingStatus: S.CONFIRMED, $or: [{ checkedInAt: { $ne: null }, checkOut: { $lte: today } }, { checkOut: { $lte: addDays(today, -3) } }] }).select('_id').limit(200).lean();
  let n = 0;
  for (const x of list) { try { await transition(x._id, S.CONFIRMED, S.COMPLETED, { completedAt: now, checkedOutAt: now }, { reason: 'auto-completed after check-out date' }); n += 1; } catch { /* concurrent change */ } }
  return { completed: n };
}
export async function releaseSettlements({ now = new Date() } = {}) {
  const s = await getSettings();
  const cutoff = new Date(now.getTime() - s.settlementDelayDays * 86_400_000);
  const list = await Booking.find({ bookingStatus: S.COMPLETED, settlementReleasedAt: null, completedAt: { $lte: cutoff } }).limit(200);
  let n = 0;
  for (const b of list) {
    if (await ledger.releaseSettlement(b)) n += 1;
    await Booking.updateOne({ _id: b._id }, { $set: { settlementReleasedAt: new Date() } });
  }
  return { released: n };
}
export { User, Refund, audit };