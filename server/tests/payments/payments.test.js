import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { startApp, stopApp, api, bearer, makeCustomer, makeVendor, makeAdmin, makeHotel, futureDate, M } from '../helpers/index.js';
import { stay, book, payAndVerify, invRow } from '../helpers/booking.js';
import { mockGateway, signWebhookForTests } from '../../src/modules/payments/providers/index.js';
import { razorpay } from '../../src/modules/payments/providers/razorpay.js';
import { reconcilePendingPayments } from '../../src/modules/payments/services/payment.service.js';
import { hmacSha256 } from '../../src/utils/crypto.js';

beforeAll(startApp); afterAll(stopApp);
beforeEach(() => mockGateway.reset());
afterEach(() => vi.restoreAllMocks());

const hook = (event, { eventId, sign = true, signature } = {}) => {
  const raw = JSON.stringify(event);
  let r = api().post('/api/v1/payments/webhook').set('Content-Type', 'application/json');
  if (eventId) r = r.set('x-razorpay-event-id', eventId);
  if (sign) r = r.set('x-razorpay-signature', signature ?? signWebhookForTests(raw));
  return r.send(raw);
};
const capturedEvent = (sim) => ({ event: 'payment.captured', payload: { payment: { entity: sim.payment } } });

async function newBooking(over = {}) {
  const v = await makeVendor(); const c = await makeCustomer(); const { hotel, room } = await makeHotel(v.vendor, { totalRooms: 2, ...over });
  const b = await book(c, stay(hotel, room));
  return { v, c, hotel, room, b, id: b.body.data.booking.id, orderId: b.body.data.payment.orderId };
}

describe('Payment signature verification', () => {
  it('checkout signature = HMAC-SHA256(secret, "order|payment") exactly as Razorpay documents', async () => {
    const { orderId } = await newBooking();
    const sim = mockGateway.simulatePayment(orderId);
    const { MOCK_SECRET } = await import('../../src/modules/payments/providers/index.js');
    expect(sim.signature).toBe(hmacSha256(MOCK_SECRET, `${orderId}|${sim.paymentId}`));
    expect(mockGateway.verifySignature(orderId, sim.paymentId, sim.signature)).toBe(true);
    const flipped = sim.signature.slice(0, -1) + (sim.signature.endsWith('0') ? '1' : '0');   // always differs from the real signature
    expect(mockGateway.verifySignature(orderId, sim.paymentId, flipped)).toBe(false);
    expect(mockGateway.verifySignature(orderId, 'pay_other', sim.signature)).toBe(false);
  });
  it('the real Razorpay provider refuses to run without credentials (never fakes success)', async () => {
    await expect(razorpay.createOrder({ amountPaise: 100, receipt: 'x' })).rejects.toMatchObject({ code: 'PAYMENT_NOT_CONFIGURED', status: 503 });
    expect(() => razorpay.verifySignature('o', 'p', 's')).toThrow(/not configured/i);
  });
  it('verify endpoint requires auth and rejects tampering', async () => {
    const { c, orderId } = await newBooking(); const sim = mockGateway.simulatePayment(orderId);
    expect((await api().post('/api/v1/payments/verify').send({ razorpay_order_id: orderId, razorpay_payment_id: sim.paymentId, razorpay_signature: sim.signature })).status).toBe(401);
    expect((await api().post('/api/v1/payments/verify').set(bearer(c.token)).send({ razorpay_order_id: orderId })).status).toBe(400);
  });
});

describe('Webhooks: authenticity, idempotency, duplicates', () => {
  it('rejects missing/invalid signatures and leaves the booking untouched', async () => {
    const { id, orderId } = await newBooking(); const sim = mockGateway.simulatePayment(orderId);
    const ev = capturedEvent(sim);
    expect((await hook(ev, { sign: false })).status).toBe(401);
    expect((await hook(ev, { signature: 'a'.repeat(64) })).status).toBe(401);
    const raw = JSON.stringify(ev);
    const tampered = await api().post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('x-razorpay-signature', signWebhookForTests(raw)).send(raw.replace('captured', 'captureX'));
    expect(tampered.status).toBe(401);                                            // body changed after signing
    expect((await M.Booking.findById(id)).bookingStatus).toBe('payment_pending');
    expect(await M.WebhookEvent.countDocuments({})).toBe(0);
  });
  it('a signed payment.captured webhook confirms the booking WITHOUT any client call; duplicates are no-ops', async () => {
    const { v, id, orderId, room } = await newBooking(); const sim = mockGateway.simulatePayment(orderId);
    const first = await hook(capturedEvent(sim), { eventId: 'evt_1' });
    expect(first.status).toBe(200); expect(first.body.data.outcome).toBe('captured');
    let b = await M.Booking.findById(id); expect(b.bookingStatus).toBe('confirmed'); expect(b.paymentStatus).toBe('paid');
    const pay = await M.Payment.findOne({ gatewayOrderId: orderId }); expect(pay.status).toBe('captured'); expect(pay.gatewayPaymentId).toBe(sim.paymentId); expect(pay.webhookEventId).toBe('evt_1');
    // Razorpay re-delivers the same event several times
    const dups = await Promise.all([hook(capturedEvent(sim), { eventId: 'evt_1' }), hook(capturedEvent(sim), { eventId: 'evt_1' }), hook(capturedEvent(sim), { eventId: 'evt_1' })]);
    expect(dups.every((d) => d.status === 200 && d.body.data.duplicate === true)).toBe(true);
    // a DIFFERENT event id for the same payment is also harmless (booking already paid)
    expect((await hook(capturedEvent(sim), { eventId: 'evt_2' })).status).toBe(200);
    expect(await M.VendorLedger.countDocuments({ vendorId: v.vendor._id })).toBe(1);
    expect(await M.Commission.countDocuments({ vendorId: v.vendor._id })).toBe(1);
    expect((await invRow(room._id, 10)).bookedRooms).toBe(1);
    b = await M.Booking.findById(id); expect(b.statusHistory.filter((h) => h.to === 'confirmed').length).toBe(1);
    expect(await M.WebhookEvent.countDocuments({ eventId: 'evt_1' })).toBe(1);
  });
  it('verify endpoint and webhook racing in parallel confirm exactly once', async () => {
    const { v, c, b, id, orderId, room } = await newBooking(); const sim = mockGateway.simulatePayment(orderId);
    const body = { razorpay_order_id: orderId, razorpay_payment_id: sim.paymentId, razorpay_signature: sim.signature };
    const results = await Promise.all([
      api().post('/api/v1/payments/verify').set(bearer(c.token)).send(body), hook(capturedEvent(sim), { eventId: 'evt_race' }),
      api().post('/api/v1/payments/verify').set(bearer(c.token)).send(body), hook(capturedEvent(sim), { eventId: 'evt_race2' }),
    ]);
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect((await M.Booking.findById(id)).bookingStatus).toBe('confirmed');
    expect((await invRow(room._id, 10)).bookedRooms).toBe(1);
    expect(await M.VendorLedger.countDocuments({ vendorId: v.vendor._id })).toBe(1);
    expect(await M.Booking.countDocuments({ _id: id, 'invoice.number': { $exists: true } })).toBe(1);
  });
  it('payment.failed webhook records the failure but keeps the hold so the customer can retry', async () => {
    const { id, orderId, c, b } = await newBooking(); const bad = mockGateway.simulatePayment(orderId, { status: 'failed' });
    expect((await hook({ event: 'payment.failed', payload: { payment: { entity: bad.payment } } }, { eventId: 'evt_f' })).body.data.outcome).toBe('failed');
    const p = await M.Payment.findOne({ gatewayOrderId: orderId }); expect(p.status).toBe('failed'); expect(p.failureReason).toMatch(/declined/);
    expect((await M.Booking.findById(id)).bookingStatus).toBe('payment_pending');
    const retry = await api().post('/api/v1/payments/orders').set(bearer(c.token)).send({ bookingId: id });
    expect(retry.body.data.orderId).toBe(orderId);                                    // same order reused for the retry
    const ok = await payAndVerify(c, b); expect(ok.res.body.data.booking.bookingStatus).toBe('confirmed');
    expect((await M.Payment.findOne({ gatewayOrderId: orderId })).status).toBe('captured');
  });
  it('a webhook whose amount does not match the booking never confirms it (and is retried by the gateway)', async () => {
    const { id, orderId } = await newBooking(); const cheap = mockGateway.simulatePayment(orderId, { amountPaise: 500 });
    const r = await hook(capturedEvent(cheap), { eventId: 'evt_mis' });
    expect(r.status).toBe(422);
    expect((await M.Booking.findById(id)).bookingStatus).toBe('payment_pending');
    expect((await M.WebhookEvent.findOne({ eventId: 'evt_mis' })).status).toBe('failed');
  });
  it('unknown orders / event types are acknowledged and ignored', async () => {
    const r = await hook({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_x', order_id: 'order_unknown', amount: 100, status: 'captured' } } } }, { eventId: 'evt_u' });
    expect(r.status).toBe(200); expect(r.body.data.outcome).toBe('ignored');
    expect((await hook({ event: 'subscription.charged', payload: {} }, { eventId: 'evt_u2' })).body.data.outcome).toBe('ignored');
    expect((await api().post('/api/v1/payments/webhook').set('Content-Type', 'application/json').set('x-razorpay-signature', signWebhookForTests('not json')).send('not json')).status).toBe(400);
  });
});

describe('Gateway failures and reconciliation', () => {
  it('if the gateway order cannot be created the hold is released immediately', async () => {
    const v = await makeVendor(); const c = await makeCustomer(); const { hotel, room } = await makeHotel(v.vendor, { totalRooms: 1 });
    const idempotencyKey = 'gateway-order-retry';
    mockGateway.failNextOrders(1);
    const r = await book(c, stay(hotel, room), idempotencyKey);
    expect(r.status).toBe(503); expect(r.body.error.code).toBe('GATEWAY_ERROR');
    const row = await invRow(room._id, 10); expect([row.availableRooms, row.reservedRooms]).toEqual([1, 0]);
    const retry = await book(c, stay(hotel, room), idempotencyKey);
    expect(retry.status).toBe(201);                                                    // same key starts a fresh booking after failed setup
    expect(retry.body.data.duplicate).toBe(false);
    expect(retry.body.data.booking.bookingStatus).toBe('payment_pending');
  });
  it('reconciliation finalises a payment whose webhook and client callback were both lost', async () => {
    const { id, orderId } = await newBooking(); mockGateway.simulatePayment(orderId);   // paid at the bank, nobody told us
    expect((await M.Booking.findById(id)).bookingStatus).toBe('payment_pending');
    const a = await makeAdmin();
    const r = await api().post('/api/v1/admin/payments/reconcile').set(bearer(a.token));
    expect(r.status).toBe(200); expect(r.body.data.confirmed).toBeGreaterThanOrEqual(1);
    expect((await M.Booking.findById(id)).bookingStatus).toBe('confirmed');
    expect((await api().post('/api/v1/admin/payments/reconcile')).status).toBe(401);
  });
  it('backs off permanent Razorpay errors and permits an explicit admin retry', async () => {
    const { id, orderId } = await newBooking();
    const payment = await M.Payment.findOne({ gatewayOrderId: orderId });
    const fetch = vi.spyOn(mockGateway, 'fetchOrderPayments').mockRejectedValueOnce({
      statusCode: 401,
      error: { code: 'AUTHENTICATION_ERROR', description: 'Invalid key_secret=never-log-this' },
    });

    const first = await reconcilePendingPayments({ olderThanMinutes: 0 });
    expect(first).toMatchObject({ checked: 1, errors: 1, confirmed: 0 });
    let updated = await M.Payment.findById(payment._id);
    expect(updated.reconciliationAttempts).toBe(1);
    expect(updated.reconciliationBlocked).toBe(true);
    expect(updated.reconciliationError).not.toContain('never-log-this');
    expect((await reconcilePendingPayments({ olderThanMinutes: 0 })).checked).toBe(0);

    const manual = await reconcilePendingPayments({ olderThanMinutes: 0, force: true });
    expect(manual).toMatchObject({ checked: 1, pending: 1 });
    updated = await M.Payment.findById(payment._id);
    expect(updated.reconciliationBlocked).toBe(false);
    expect((await M.Booking.findById(id)).bookingStatus).toBe('payment_pending');
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('claims a stale payment once when reconcilers overlap', async () => {
    const { orderId } = await newBooking();
    let releaseFetch;
    let startedFetch;
    const started = new Promise((resolve) => { startedFetch = resolve; });
    const waitForFetch = new Promise((resolve) => { releaseFetch = resolve; });
    const fetch = vi.spyOn(mockGateway, 'fetchOrderPayments').mockImplementation(async () => {
      startedFetch();
      await waitForFetch;
      return { items: [] };
    });

    const firstRun = reconcilePendingPayments({ olderThanMinutes: 0 });
    await started;
    const overlappingRun = reconcilePendingPayments({ olderThanMinutes: 0 });
    releaseFetch();
    const [first, second] = await Promise.all([firstRun, overlappingRun]);
    expect(first.checked + second.checked).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect((await M.Payment.findOne({ gatewayOrderId: orderId })).reconciliationAttempts).toBe(1);
  });
  it('does not confirm or overwrite a booking for an authorized payment', async () => {
    const { id, orderId } = await newBooking();
    const payment = await M.Payment.findOne({ gatewayOrderId: orderId });
    mockGateway.simulatePayment(orderId, { status: 'authorized' });

    const result = await reconcilePendingPayments({ olderThanMinutes: 0 });
    expect(result).toMatchObject({ checked: 1, pending: 1, confirmed: 0 });
    expect((await M.Payment.findById(payment._id)).status).toBe('created');
    expect((await M.Booking.findById(id)).bookingStatus).toBe('payment_pending');
  });
  it('rejects captured gateway data without a payment ID', async () => {
    const { id, orderId } = await newBooking();
    const payment = await M.Payment.findOne({ gatewayOrderId: orderId });
    vi.spyOn(mockGateway, 'fetchOrderPayments').mockResolvedValueOnce({
      items: [{ id: '', order_id: orderId, amount: payment.amountPaise, currency: payment.currency, status: 'captured' }],
    });

    const result = await reconcilePendingPayments({ olderThanMinutes: 0 });
    expect(result).toMatchObject({ checked: 1, errors: 1, confirmed: 0 });
    expect((await M.Booking.findById(id)).bookingStatus).toBe('payment_pending');
  });
  it('refund.processed webhook updates the refund once', async () => {
    const { c, b, id, orderId } = await newBooking(); await payAndVerify(c, b);
    mockGateway.failNextRefunds(1);
    await api().post(`/api/v1/bookings/${id}/cancel`).set(bearer(c.token)).send({ reason: 'Plans changed' });   // gateway refund fails -> stays pending
    const refund = await M.Refund.findOne({ bookingId: id }); expect(refund.status).toBe('failed');
    const ev = { event: 'refund.processed', payload: { refund: { entity: { id: 'rfnd_hook1', payment_id: 'p', amount: refund.amountPaise, receipt: refund.idempotencyKey } } } };
    expect((await hook(ev, { eventId: 'evt_r1' })).body.data.outcome).toBe('refund_processed');
    expect((await hook(ev, { eventId: 'evt_r1' })).body.data.duplicate).toBe(true);
    const r2 = await M.Refund.findById(refund._id); expect(r2.status).toBe('processed'); expect(r2.gatewayRefundId).toBe('rfnd_hook1');
    expect((await M.Payment.findOne({ gatewayOrderId: orderId })).refundedAmount).toBe(refund.amount);
    expect((await M.Booking.findById(id)).bookingStatus).toBe('refunded');
  });

  it('dev mock-checkout endpoint simulates gateway callback for /payments/verify and rejects other users', async () => {
    const { c, id, orderId } = await newBooking(); const other = await makeCustomer();
    const denied = await api().post('/api/v1/payments/mock-checkout').set(bearer(other.token)).send({ orderId });
    expect(denied.status).toBe(404);
    const sim = await api().post('/api/v1/payments/mock-checkout').set(bearer(c.token)).send({ orderId, outcome: 'captured', method: 'upi' });
    expect(sim.status).toBe(200);
    const ver = await api().post('/api/v1/payments/verify').set(bearer(c.token)).send({
      razorpay_order_id: sim.body.data.razorpay_order_id,
      razorpay_payment_id: sim.body.data.razorpay_payment_id,
      razorpay_signature: sim.body.data.razorpay_signature,
    });
    expect(ver.status).toBe(200);
    expect(ver.body.data.booking.bookingStatus).toBe('confirmed');
    expect((await M.Booking.findById(id)).paymentStatus).toBe('paid');
  });
});
