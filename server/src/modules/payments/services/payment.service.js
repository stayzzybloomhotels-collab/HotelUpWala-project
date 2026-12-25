import { Payment, Booking, WebhookEvent, Refund } from '../../../models/index.js';
import ApiError from '../../../utils/ApiError.js';
import env from '../../../config/env.js';
import { toPaise } from '../../../utils/money.js';
import { sha256 } from '../../../utils/crypto.js';
import { getGateway, mockGateway, verifyWebhookSignature } from '../providers/index.js';
import { confirmPaid } from '../../bookings/services/booking.service.js';
import { markRefundProcessed, markRefundFailed } from './refund.service.js';
import { BOOKING_STATUS as S, PAYMENT_TXN_STATUS as P } from '../../../constants/index.js';
import { notifyAdmins, notify } from '../../notifications/services/notification.service.js';
import logger from '../../../config/logger.js';
import { logPaymentGatewayFailure, paymentErrorContext } from '../paymentDiagnostics.js';

const publicOrder = (payment, booking, gw) => ({
  paymentId: payment._id, orderId: payment.gatewayOrderId, amount: payment.amountPaise, amountRupees: payment.amount, currency: payment.currency,
  keyId: gw.keyId, bookingId: booking._id, bookingNumber: booking.bookingNumber, holdExpiresAt: booking.holdExpiresAt, gateway: payment.gateway,
});

/** One gateway order per booking; retries reuse it (the customer can retry a failed attempt on the same order). */
export async function createOrderForBooking(booking) {
  if (booking.bookingStatus !== S.PAYMENT_PENDING) throw ApiError.conflict(`This booking is ${booking.bookingStatus}; payment is not possible`, 'NOT_PAYABLE');
  if (booking.holdExpiresAt && booking.holdExpiresAt < new Date()) throw ApiError.conflict('The booking hold has expired. Please search again.', 'HOLD_EXPIRED');
  const gw = getGateway();
  const existing = await Payment.findOne({ bookingId: booking._id, status: { $in: [P.CREATED, P.FAILED] } }).sort({ createdAt: -1 });
  if (existing) {
    const expectedPaise = toPaise(booking.totalAmount);
    if (existing.gateway !== gw.name || existing.amountPaise !== expectedPaise || existing.currency !== 'INR') {
      throw ApiError.conflict('The existing unpaid payment order belongs to an older quote or gateway configuration. Cancel this checkout and create a new booking.', 'STALE_PAYMENT_ORDER');
    }
    return publicOrder(existing, booking, gw);
  }
  let order;
  try {
    order = await gw.createOrder({ amountPaise: toPaise(booking.totalAmount), currency: 'INR', receipt: booking.bookingNumber, notes: { bookingId: String(booking._id), bookingNumber: booking.bookingNumber } });
  } catch (error) {
    logPaymentGatewayFailure('create_order', gw.name, error);
    if (error?.isOperational) throw error;
    throw ApiError.unavailable('Payment gateway is unavailable. Please try again shortly.', 'GATEWAY_ERROR');
  }
  const payment = await Payment.create({ bookingId: booking._id, customerId: booking.customerId, gateway: gw.name, gatewayOrderId: order.id, amount: booking.totalAmount, amountPaise: toPaise(booking.totalAmount), currency: 'INR', status: P.CREATED, idempotencyKey: `order:${booking._id}:${order.id}` });
  return publicOrder(payment, booking, gw);
}

/** Shared by verify + webhook + reconciliation. Never trusts a client-supplied amount: the gateway's own record must match. */
async function finalizeCaptured(payment, gwPayment, { signatureVerified = false, webhookEventId } = {}) {
  if (gwPayment.status !== 'captured') {
    await Payment.updateOne({ _id: payment._id }, { $set: { status: P.FAILED, failureReason: 'payment_not_captured', raw: gwPayment } });
    throw ApiError.conflict('Payment is not captured yet', 'PAYMENT_NOT_CAPTURED');
  }
  if (!gwPayment.id || gwPayment.order_id !== payment.gatewayOrderId || Number(gwPayment.amount) !== payment.amountPaise || gwPayment.currency !== payment.currency) {
    await Payment.updateOne({ _id: payment._id }, { $set: { failureReason: 'amount_or_order_mismatch', raw: gwPayment } });
    await notifyAdmins({ type: 'payment_mismatch', title: 'Payment mismatch', message: `Order ${payment.gatewayOrderId}: gateway amount ${gwPayment.amount} vs expected ${payment.amountPaise}`, data: { paymentId: payment._id } });
    throw ApiError.unprocessable('Payment details do not match the booking', 'PAYMENT_MISMATCH');
  }
  const upd = await Payment.findOneAndUpdate({ _id: payment._id }, { $set: { status: P.CAPTURED, gatewayPaymentId: gwPayment.id, paymentMethod: gwPayment.method, capturedAt: new Date(), failureReason: undefined, raw: gwPayment, ...(signatureVerified && { signatureVerified: true }), ...(webhookEventId && { webhookEventId }) } }, { returnDocument: 'after' });
  const res = await confirmPaid(upd.bookingId, upd);
  return { payment: upd, ...res };
}

export async function verifyPayment(user, { orderId, paymentId, signature }) {
  const payment = await Payment.findOne({ gatewayOrderId: orderId, customerId: user._id });
  if (!payment) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
  const gw = getGateway();
  if (!gw.verifySignature(orderId, paymentId, signature)) {
    await Payment.updateOne({ _id: payment._id }, { $set: { failureReason: 'invalid_signature' } });
    throw ApiError.badRequest('Payment signature verification failed', 'INVALID_SIGNATURE');
  }
  // The signature proves the checkout result was issued by the gateway; we STILL ask the gateway for the authoritative payment record.
  let gp = await gw.fetchPayment(paymentId);
  if (gp.status === 'authorized') gp = await gw.capture(paymentId, payment.amountPaise, payment.currency);
  if (gp.status === 'failed') { await recordFailure(payment, gp); throw ApiError.unprocessable(gp.error_description || 'Payment failed', 'PAYMENT_FAILED'); }
  if (gp.status !== 'captured') throw ApiError.conflict('Payment is not captured yet. We will confirm your booking as soon as the bank confirms it.', 'PAYMENT_NOT_CAPTURED');
  const r = await finalizeCaptured(payment, gp, { signatureVerified: true });
  return { booking: r.booking, already: r.already, late: r.late };
}

export async function recordFailure(payment, gp) {
  const reason = gp?.error_description || gp?.error_reason || 'Payment failed';
  const upd = await Payment.findOneAndUpdate({ _id: payment._id, status: { $ne: P.CAPTURED } }, { $set: { status: P.FAILED, failureReason: String(reason).slice(0, 300), paymentMethod: gp?.method, raw: gp } }, { returnDocument: 'after' });
  if (upd) await notify(payment.customerId, { type: 'payment_failed', title: 'Payment failed', message: `${reason}. You can retry until your hold expires.`, data: { bookingId: payment.bookingId } });
  return upd;
}

/** Client-reported failure (e.g. checkout modal closed / declined). Only records; the gateway remains the source of truth. */
export async function reportFailure(user, { orderId, reason }) {
  const payment = await Payment.findOne({ gatewayOrderId: orderId, customerId: user._id });
  if (!payment) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
  if (payment.status === P.CAPTURED) return { ignored: true };
  await Payment.updateOne({ _id: payment._id, status: { $ne: P.CAPTURED } }, { $set: { status: P.FAILED, failureReason: String(reason || 'Reported failed by client').slice(0, 300) } });
  return { recorded: true };
}

/** Development/test helper when PAYMENT_PROVIDER=mock: simulates the gateway checkout callback so /payments/verify can run end-to-end. */
export async function simulateMockCheckout(user, { orderId, outcome = 'captured', method = 'upi' }) {
  if (env.isProd || env.PAYMENT_PROVIDER !== 'mock') throw ApiError.notFound('Not found');
  const payment = await Payment.findOne({ gatewayOrderId: orderId, customerId: user._id });
  if (!payment) throw ApiError.notFound('Order not found', 'ORDER_NOT_FOUND');
  const sim = mockGateway.simulatePayment(orderId, { status: outcome, method });
  if (outcome === 'failed') {
    return { status: 'failed', orderId, paymentId: sim.paymentId, reason: sim.payment.error_description || 'Payment declined by bank' };
  }
  return { status: 'captured', razorpay_order_id: orderId, razorpay_payment_id: sim.paymentId, razorpay_signature: sim.signature };
}

export async function handleWebhook(rawBody, signature, eventIdHeader) {
  if (!verifyWebhookSignature(rawBody, signature)) throw ApiError.unauthorized('Invalid webhook signature', 'INVALID_SIGNATURE');
  let event; try { event = JSON.parse(rawBody.toString('utf8')); } catch { throw ApiError.badRequest('Malformed webhook body', 'MALFORMED_JSON'); }
  const eventId = eventIdHeader || sha256(rawBody);
  let rec;
  try { rec = await WebhookEvent.create({ gateway: getGateway().name, eventId, eventType: event.event, payload: event }); }
  catch (e) {
    if (e.code !== 11000) throw e;
    rec = await WebhookEvent.findOne({ gateway: getGateway().name, eventId });
    if (rec.status === 'processed' || rec.status === 'ignored') return { duplicate: true };
  }
  try {
    const outcome = await processEvent(event, eventId);
    await WebhookEvent.updateOne({ _id: rec._id }, { $set: { status: outcome === 'ignored' ? 'ignored' : 'processed', processedAt: new Date(), error: undefined } });
    return { processed: true, outcome };
  } catch (e) {
    await WebhookEvent.updateOne({ _id: rec._id }, { $set: { status: 'failed', error: String(e.message).slice(0, 300) } });
    throw e; // non-2xx => gateway retries; re-delivery is safe (idempotent)
  }
}

async function processEvent(event, eventId) {
  const pe = event.payload?.payment?.entity; const re = event.payload?.refund?.entity;
  switch (event.event) {
    case 'payment.captured': case 'order.paid': case 'payment.authorized': {
      if (!pe) return 'ignored';
      const payment = await Payment.findOne({ gatewayOrderId: pe.order_id });
      if (!payment) return 'ignored';
      let gp = pe;
      if (event.event === 'payment.authorized') gp = await getGateway().capture(pe.id, payment.amountPaise, payment.currency);
      await finalizeCaptured(payment, gp, { webhookEventId: eventId });
      return 'captured';
    }
    case 'payment.failed': {
      const payment = pe && await Payment.findOne({ gatewayOrderId: pe.order_id });
      if (!payment) return 'ignored';
      await recordFailure(payment, pe); return 'failed';
    }
    case 'refund.processed': {
      const r = re && await Refund.findOne({ $or: [{ gatewayRefundId: re.id }, { idempotencyKey: re.receipt }] });
      if (!r) return 'ignored';
      await markRefundProcessed(r._id, re.id); return 'refund_processed';
    }
    case 'refund.failed': {
      const r = re && await Refund.findOne({ $or: [{ gatewayRefundId: re.id }, { idempotencyKey: re.receipt }] });
      if (!r) return 'ignored';
      await markRefundFailed(r._id, 'Gateway reported refund failure'); return 'refund_failed';
    }
    default: return 'ignored';
  }
}

/** Safety net for lost webhooks: ask the gateway about stale unpaid orders and finalise any that were actually paid. */
export async function reconcilePendingPayments({ olderThanMinutes = 2, limit = 100, force = false } = {}) {
  const now = new Date();
  const cutoff = new Date(now.getTime() - olderThanMinutes * 60_000);
  const staleCutoff = new Date(now.getTime() - 48 * 3_600_000);
  const retryFilters = force ? [] : [
    { reconciliationBlocked: { $ne: true } },
    { $or: [{ nextReconciliationAt: { $exists: false } }, { nextReconciliationAt: { $lte: now } }] },
  ];
  const candidates = await Payment.find({
    status: { $in: [P.CREATED, P.FAILED] },
    createdAt: { $lt: cutoff, $gt: staleCutoff },
    $and: [
      ...retryFilters,
      { $or: [{ reconciliationLockUntil: { $exists: false } }, { reconciliationLockUntil: { $lte: now } }] },
    ],
  }).sort({ createdAt: 1 }).select('_id').limit(limit).lean();
  const out = { checked: 0, confirmed: 0, pending: 0, errors: 0 };
  for (const candidate of candidates) {
    const claimNow = new Date();
    const p = await Payment.findOneAndUpdate(
      {
        _id: candidate._id,
        status: { $in: [P.CREATED, P.FAILED] },
        $and: [
          ...retryFilters.map((filter) => filter.$or
            ? { $or: [{ nextReconciliationAt: { $exists: false } }, { nextReconciliationAt: { $lte: claimNow } }] }
            : filter),
          { $or: [{ reconciliationLockUntil: { $exists: false } }, { reconciliationLockUntil: { $lte: claimNow } }] },
        ],
      },
      {
        $inc: { reconciliationAttempts: 1 },
        $set: { lastReconciliationAt: claimNow, reconciliationLockUntil: new Date(claimNow.getTime() + 120_000) },
      },
      { returnDocument: 'after' },
    );
    if (!p) continue;
    out.checked += 1;
    const attempt = p.reconciliationAttempts;
    try {
      if (!p.gatewayOrderId) {
        const error = new Error('Payment record has no gateway order ID');
        error.status = 400;
        error.code = 'MISSING_GATEWAY_ORDER_ID';
        throw error;
      }
      const response = await getGateway().fetchOrderPayments(p.gatewayOrderId);
      if (!Array.isArray(response?.items)) throw new Error('Razorpay order-payments response did not contain an items array');
      const { items } = response;
      const cap = items.find((i) => i.status === 'captured');
      if (cap) {
        await finalizeCaptured(p, cap);
        out.confirmed += 1;
        await Payment.updateOne({ _id: p._id }, {
          $unset: { reconciliationLockUntil: 1, nextReconciliationAt: 1, reconciliationError: 1 },
          $set: { reconciliationBlocked: false },
        });
      } else {
        out.pending += 1;
        const delayMinutes = Math.min(360, 5 * (2 ** Math.min(attempt - 1, 7)));
        await Payment.updateOne(
          { _id: p._id, status: { $in: [P.CREATED, P.FAILED] } },
          {
            $set: { nextReconciliationAt: new Date(Date.now() + delayMinutes * 60_000), reconciliationBlocked: false },
            $unset: { reconciliationLockUntil: 1, reconciliationError: 1 },
          },
        );
      }
    } catch (error) {
      out.errors += 1;
      const details = paymentErrorContext(error);
      const status = Number(error?.statusCode ?? error?.status ?? error?.response?.status);
      const permanent = status >= 400 && status < 500 && ![408, 425, 429].includes(status);
      const delayMinutes = Math.min(360, 5 * (2 ** Math.min(attempt - 1, 7)));
      const safeSummary = `${details.errorCode || details.httpStatus || details.errorName || 'ERROR'}: ${details.description}`.slice(0, 300);
      await Payment.updateOne(
        { _id: p._id, status: { $in: [P.CREATED, P.FAILED] } },
        {
          $set: {
            reconciliationBlocked: permanent,
            reconciliationError: safeSummary,
            ...(permanent ? {} : { nextReconciliationAt: new Date(Date.now() + delayMinutes * 60_000) }),
          },
          $unset: { reconciliationLockUntil: 1, ...(permanent ? { nextReconciliationAt: 1 } : {}) },
        },
      );
      logger.warn('payment.reconciliation.failed', {
        orderId: p.gatewayOrderId,
        paymentId: p.gatewayPaymentId,
        attempt,
        retryBlocked: permanent,
        ...details,
      });
    }
  }
  return out;
}
export { Booking };