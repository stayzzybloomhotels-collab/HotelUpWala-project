import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startApp, stopApp, api, bearer, makeCustomer, makeVendor, makeAdmin, makeHotel, futureDate, M } from '../helpers/index.js';
import { stay, book, payAndVerify, bookAndPay, invRow, POLICY, feeOf, totalOf, cancelAs } from '../helpers/booking.js';
import { mockGateway } from '../../src/modules/payments/providers/index.js';
import { getBalances } from '../../src/modules/payouts/services/ledger.service.js';
import { retryPendingRefunds } from '../../src/modules/payments/services/refund.service.js';
import { releaseSettlements } from '../../src/modules/bookings/services/booking.service.js';

beforeAll(startApp); afterAll(stopApp);
beforeEach(() => mockGateway.reset());

async function paid({ policy = 'free', hotelExtra = {}, days = [10, 12], rooms = 3 } = {}) {
  const v = await makeVendor(); const c = await makeCustomer();
  const { hotel, room } = await makeHotel(v.vendor, { totalRooms: rooms, extra: { cancellationPolicy: POLICY(policy), ...hotelExtra } });
  const b = await book(c, stay(hotel, room, { checkIn: futureDate(days[0]), checkOut: futureDate(days[1]) }));
  expect(b.status).toBe(201);
  await payAndVerify(c, b);
  return { v, c, hotel, room, b, id: b.body.data.booking.id, fee: feeOf(b), total: totalOf(b) };
}

describe('Cancellation policy and refund eligibility', () => {
  it('FREE policy, cancelled >24h before check-in: 100% of the refundable amount (platform fee kept), full vendor reversal, inventory released', async () => {
    const x = await paid({ policy: 'free' });
    const prev = await api().get(`/api/v1/bookings/${x.id}/cancellation-preview`).set(bearer(x.c.token));
    expect(prev.body.data).toMatchObject({ cancellable: true, refundPercent: 100 }); expect(prev.body.data.refundAmount).toBeCloseTo(x.total - x.fee, 2);
    expect((await M.Booking.findById(x.id)).bookingStatus).toBe('confirmed');                       // preview changes nothing
    const r = await cancelAs(x.c, x.id);
    expect(r.status).toBe(200); expect(r.body.data.refund.amount).toBeCloseTo(x.total - x.fee, 2);
    const b = await M.Booking.findById(x.id);
    expect(b.bookingStatus).toBe('refunded'); expect(b.refundStatus).toBe('processed'); expect(b.paymentStatus).toBe('partially_refunded'); // fee retained
    expect(b.statusHistory.map((h) => h.to)).toEqual(['payment_pending', 'confirmed', 'cancelled', 'refund_pending', 'refunded']);
    const row = await invRow(x.room._id, 10); expect([row.availableRooms, row.bookedRooms]).toEqual([3, 0]);
    const bal = await getBalances(x.v.vendor._id); expect([bal.pendingSettlement, bal.availableBalance]).toEqual([0, 0]);
    expect((await M.Commission.findOne({ bookingId: x.id })).status).toBe('reversed');
    expect((await M.Payment.findOne({ bookingId: x.id })).refundedAmount).toBeCloseTo(x.total - x.fee, 2);
    // cannot cancel twice
    expect((await cancelAs(x.c, x.id)).status).toBe(409);
    expect(await M.Refund.countDocuments({ bookingId: x.id })).toBe(1);
  });
  it('MODERATE policy 24-72h before check-in: 50% refund; vendor keeps the other half', async () => {
    const x = await paid({ policy: 'moderate', days: [2, 4] });
    const r = await cancelAs(x.c, x.id);
    expect(r.body.data.refund.percent).toBe(50);
    expect(r.body.data.refund.amount).toBeCloseTo((x.total - x.fee) * 0.5, 2);
    const c = await M.Commission.findOne({ bookingId: x.id });
    const bal = await getBalances(x.v.vendor._id);
    expect(bal.pendingSettlement).toBe(0); expect(bal.availableBalance).toBeCloseTo(c.vendorNet * 0.5, 2);   // retained half is now payable
    expect(c.status).toBe('partially_reversed');
    expect((await M.Booking.findById(x.id)).cancellationDetails.penaltyAmount).toBeCloseTo((x.total - x.fee) * 0.5, 2);
  });
  it('NON-REFUNDABLE: cancellation allowed but 0% refund, no refund record, vendor keeps everything', async () => {
    const x = await paid({ policy: 'non_refundable' });
    const r = await cancelAs(x.c, x.id);
    expect(r.status).toBe(200); expect(r.body.data.refund).toBeNull();
    const b = await M.Booking.findById(x.id);
    expect(b.bookingStatus).toBe('cancelled'); expect(b.refundStatus).toBe('none'); expect(b.cancellationDetails.refundPercent).toBe(0);
    expect(await M.Refund.countDocuments({ bookingId: x.id })).toBe(0);
    expect((await invRow(x.room._id, 10)).bookedRooms).toBe(0);                                      // rooms are resellable
    const c = await M.Commission.findOne({ bookingId: x.id }); const bal = await getBalances(x.v.vendor._id);
    expect(bal.availableBalance).toBeCloseTo(c.vendorNet, 2); expect(c.status).toBe('accrued');
  });
  it('FREE policy but inside the 24h window => 0% refund', async () => {
    const x = await paid({ policy: 'free', hotelExtra: { checkInTime: '23:59' }, days: [0, 1] });      // check-in is later today
    const r = await cancelAs(x.c, x.id);
    expect(r.status).toBe(200); expect(r.body.data.booking.cancellation.refundPercent).toBe(0); expect(r.body.data.refund).toBeNull();
  });
  it("uses the policy SNAPSHOT: later changes to the hotel's policy do not affect an existing booking", async () => {
    const x = await paid({ policy: 'free' });
    await M.Hotel.updateOne({ _id: x.hotel._id }, { $set: { cancellationPolicy: POLICY('non_refundable') } });
    const r = await cancelAs(x.c, x.id);
    expect(r.body.data.refund.percent).toBe(100);
  });
  it('hotel-initiated cancellation refunds 100% INCLUDING the platform fee and reverses vendor earnings', async () => {
    const x = await paid({ policy: 'non_refundable' });
    expect((await api().post(`/api/v1/vendor/bookings/${x.id}/cancel`).set(bearer(x.v.token)).send({})).status).toBe(400);
    const r = await api().post(`/api/v1/vendor/bookings/${x.id}/cancel`).set(bearer(x.v.token)).send({ reason: 'Overbooked by the hotel' });
    expect(r.status).toBe(200);
    const refund = await M.Refund.findOne({ bookingId: x.id });
    expect(refund.amount).toBeCloseTo(x.total, 2); expect(refund.type).toBe('vendor_rejected'); expect(refund.status).toBe('processed');
    expect((await M.Payment.findOne({ bookingId: x.id })).status).toBe('refunded');
    const bal = await getBalances(x.v.vendor._id); expect([bal.pendingSettlement, bal.availableBalance]).toEqual([0, 0]);
  });
  it('abandoning an unpaid checkout releases the hold; other customers cannot cancel it; cancel needs a reason', async () => {
    const v = await makeVendor(); const c = await makeCustomer(); const o = await makeCustomer(); const { hotel, room } = await makeHotel(v.vendor, { totalRooms: 1 });
    const b = await book(c, stay(hotel, room)); const id = b.body.data.booking.id;
    expect((await cancelAs(o, id)).status).toBe(404);
    expect((await api().post(`/api/v1/bookings/${id}/cancel`).set(bearer(c.token)).send({})).status).toBe(400);
    expect((await cancelAs(c, id)).status).toBe(200);
    expect((await M.Booking.findById(id)).bookingStatus).toBe('failed');
    const row = await invRow(room._id, 10); expect([row.availableRooms, row.reservedRooms]).toEqual([1, 0]);
  });
  it('after the check-in time a customer must ask; admin approves a custom refund %; vendor can see the request', async () => {
    const x = await paid({ policy: 'free', hotelExtra: { checkInTime: '00:00' }, days: [0, 1] });
    const direct = await cancelAs(x.c, x.id); expect(direct.status).toBe(409); expect(direct.body.error.code).toBe('CHECKIN_PASSED');
    expect((await api().get(`/api/v1/bookings/${x.id}/cancellation-preview`).set(bearer(x.c.token))).body.data).toMatchObject({ cancellable: false, canRequest: true });
    expect((await api().post(`/api/v1/bookings/${x.id}/cancellation-request`).set(bearer(x.c.token)).send({ reason: 'Family emergency, could not travel' })).status).toBe(200);
    expect((await api().post(`/api/v1/bookings/${x.id}/cancellation-request`).set(bearer(x.c.token)).send({ reason: 'Family emergency, could not travel' })).status).toBe(409); // duplicate
    const vl = await api().get('/api/v1/vendor/bookings?cancellationRequests=true').set(bearer(x.v.token));
    expect(vl.body.data.length).toBe(1); expect(vl.body.data[0].cancellationRequest.status).toBe('requested');
    const a = await makeAdmin();
    const dec = await api().post(`/api/v1/admin/bookings/${x.id}/cancellation-request`).set(bearer(a.token)).send({ approve: true, refundPercent: 60, note: 'Approved as goodwill' });
    expect(dec.status).toBe(200);
    const refund = await M.Refund.findOne({ bookingId: x.id }); expect(refund.amount).toBeCloseTo((x.total - x.fee) * 0.6, 2);
    expect((await M.Booking.findById(x.id)).cancellationRequest.status).toBe('approved');
    expect(await M.AuditLog.countDocuments({ action: 'cancellation_request.approve', entityId: x.b.body.data.booking.id })).toBe(1);
  });
});

describe('Refund processing failures and retries', () => {
  it('a failed gateway refund keeps the booking in refund_pending; admin retry and the retry job complete it exactly once', async () => {
    const x = await paid(); mockGateway.failNextRefunds(1);
    await cancelAs(x.c, x.id);
    let b = await M.Booking.findById(x.id); let rf = await M.Refund.findOne({ bookingId: x.id });
    expect(b.bookingStatus).toBe('refund_pending'); expect(b.refundStatus).toBe('failed'); expect(rf.status).toBe('failed'); expect(rf.attempts).toBe(1);
    const a = await makeAdmin();
    const retry = await api().post(`/api/v1/admin/refunds/${rf._id}/retry`).set(bearer(a.token));
    expect(retry.body.data.status).toBe('processed');
    b = await M.Booking.findById(x.id); expect(b.bookingStatus).toBe('refunded');
    const again = await api().post(`/api/v1/admin/refunds/${rf._id}/retry`).set(bearer(a.token));
    expect(again.body.data.status).toBe('processed');
    expect((await M.Payment.findOne({ bookingId: x.id })).refundedAmount).toBeCloseTo(x.total - x.fee, 2);  // never refunded twice
    // job path
    const y = await paid(); mockGateway.failNextRefunds(1); await cancelAs(y.c, y.id);
    await M.Refund.updateMany({ bookingId: y.id }, { $set: { updatedAt: new Date(Date.now() - 5 * 60_000) } }, { timestamps: false });
    expect(await retryPendingRefunds()).toMatchObject({ processed: 1 });
    expect((await M.Booking.findById(y.id)).bookingStatus).toBe('refunded');
  });
  it('admin goodwill refund cannot exceed what was paid', async () => {
    const x = await paid(); const a = await makeAdmin();
    const over = await api().post(`/api/v1/admin/bookings/${x.id}/refund`).set(bearer(a.token)).send({ amount: x.total * 5, reason: 'Compensation for noise complaint' });
    expect(over.status).toBe(200); expect(over.body.data.amount).toBeCloseTo(x.total, 2);                 // capped to the captured amount
  });
});

describe('Vendor-approval bookings (instantBooking = false)', () => {
  it('pays into "pending", vendor accepts (ledger credited then) or rejects (full automatic refund)', async () => {
    const v = await makeVendor(); const c = await makeCustomer(); const c2 = await makeCustomer();
    const { hotel, room } = await makeHotel(v.vendor, { totalRooms: 2, extra: { instantBooking: false } });
    const b1 = await book(c, stay(hotel, room)); await payAndVerify(c, b1); const id1 = b1.body.data.booking.id;
    expect((await M.Booking.findById(id1)).bookingStatus).toBe('pending');
    expect(await M.VendorLedger.countDocuments({ vendorId: v.vendor._id })).toBe(0);                       // no earnings before acceptance
    expect((await invRow(room._id, 10)).bookedRooms).toBe(1);                                                // but the room IS held for the paying guest
    const acc = await api().post(`/api/v1/vendor/bookings/${id1}/accept`).set(bearer(v.token));
    expect(acc.status).toBe(200); expect(acc.body.data.bookingStatus).toBe('confirmed');
    expect(await M.VendorLedger.countDocuments({ vendorId: v.vendor._id })).toBe(1);
    expect((await api().get(`/api/v1/bookings/${id1}/invoice`).set(bearer(c.token))).status).toBe(200);
    expect((await api().post(`/api/v1/vendor/bookings/${id1}/accept`).set(bearer(v.token))).status).toBe(409);

    const b2 = await book(c2, stay(hotel, room)); await payAndVerify(c2, b2); const id2 = b2.body.data.booking.id;
    expect((await api().post(`/api/v1/vendor/bookings/${id2}/reject`).set(bearer(v.token)).send({ reason: 'Property closed for maintenance' })).status).toBe(200);
    const refund = await M.Refund.findOne({ bookingId: id2 });
    expect(refund.amount).toBeCloseTo(totalOf(b2), 2); expect(refund.status).toBe('processed');
    expect((await M.Booking.findById(id2)).bookingStatus).toBe('refunded');
    expect((await invRow(room._id, 10)).bookedRooms).toBe(1);                                                // rejected room is free again
    expect(await M.VendorLedger.countDocuments({ vendorId: v.vendor._id })).toBe(1);
  });
});

describe('Stay lifecycle: check-in, check-out, no-show, settlement release', () => {
  it('check-in -> check-out -> completed; vendor funds become available only after the settlement delay', async () => {
    const x = await paid({ hotelExtra: { checkInTime: '00:00' }, days: [0, 1] });
    const vb = (p) => api().post(`/api/v1/vendor/bookings/${x.id}/${p}`).set(bearer(x.v.token));
    expect((await vb('check-out')).status).toBe(409);                                                       // must check in first
    expect((await vb('check-in')).status).toBe(200);
    expect((await vb('check-in')).status).toBe(409);                                                        // already checked in
    expect((await vb('no-show')).status).toBe(409);                                                         // arrived guests are not no-shows
    expect((await vb('check-out')).body.data.bookingStatus).toBe('completed');
    const c = await M.Commission.findOne({ bookingId: x.id });
    let bal = await getBalances(x.v.vendor._id); expect([bal.pendingSettlement, bal.availableBalance]).toEqual([c.vendorNet, 0]);
    expect(await releaseSettlements()).toMatchObject({ released: 0 });                                      // delay (1 day) not over
    await M.Booking.updateOne({ _id: x.id }, { $set: { completedAt: new Date(Date.now() - 2 * 86400000) } });
    expect(await releaseSettlements()).toMatchObject({ released: 1 });
    bal = await getBalances(x.v.vendor._id); expect([bal.pendingSettlement, bal.availableBalance]).toEqual([0, c.vendorNet]);
    expect(await releaseSettlements()).toMatchObject({ released: 0 });                                      // idempotent
    expect(await M.VendorLedger.countDocuments({ vendorId: x.v.vendor._id, type: 'booking_release' })).toBe(1);
    expect((await api().post(`/api/v1/bookings/${x.id}/cancel`).set(bearer(x.c.token)).send({ reason: 'too late' })).status).toBe(409); // completed stays cannot be cancelled
  });
  it('no-show: booking closes without refund, vendor keeps the earnings and the nights stay marked', async () => {
    const x = await paid({ hotelExtra: { checkInTime: '00:00' }, days: [0, 1] });
    const r = await api().post(`/api/v1/vendor/bookings/${x.id}/no-show`).set(bearer(x.v.token));
    expect(r.status).toBe(200);
    const b = await M.Booking.findById(x.id); expect(b.bookingStatus).toBe('cancelled'); expect(b.noShow).toBe(true); expect(b.refundStatus).toBe('none');
    expect(await M.Refund.countDocuments({ bookingId: x.id })).toBe(0);
    const c = await M.Commission.findOne({ bookingId: x.id }); expect((await getBalances(x.v.vendor._id)).availableBalance).toBeCloseTo(c.vendorNet, 2);
  });
  it('no-show is refused before the check-in time', async () => {
    const x = await paid({ days: [10, 11] });
    expect((await api().post(`/api/v1/vendor/bookings/${x.id}/no-show`).set(bearer(x.v.token))).status).toBe(409);
    expect((await api().post(`/api/v1/vendor/bookings/${x.id}/check-in`).set(bearer(x.v.token))).body.error.code).toBe('TOO_EARLY');
  });
  it('counts vendor cancellations and flags the vendor for admins at the configured threshold', async () => {
    const v = await makeVendor();
    const { hotel, room } = await makeHotel(v.vendor, { totalRooms: 5 });
    for (let index = 0; index < 3; index += 1) {
      const c = await makeCustomer();
      const b = await book(c, stay(hotel, room, { checkIn: futureDate(10), checkOut: futureDate(12) }));
      await payAndVerify(c, b);
      const cancelled = await api()
        .post(`/api/v1/vendor/bookings/${b.body.data.booking.id}/cancel`)
        .set(bearer(v.token))
        .send({ reason: 'Operational issue confirmed by hotel staff' });
      expect(cancelled.status).toBe(200);
    }
    const stored = await M.Vendor.findById(v.vendor._id);
    expect(stored.vendorCancellationCount).toBe(3);
    expect(stored.vendorCancellationFlaggedAt).toBeInstanceOf(Date);
  });
  it('lets the customer dispute a recorded no-show through a support ticket without counting it as a vendor cancellation', async () => {
    const x = await paid({ hotelExtra: { checkInTime: '00:00' }, days: [0, 1] });
    const noShow = await api().post(`/api/v1/vendor/bookings/${x.id}/no-show`).set(bearer(x.v.token));
    expect(noShow.status).toBe(200);
    expect((await M.Booking.findById(x.id)).noShow).toBe(true);
    expect((await api().get(`/api/v1/bookings/${x.id}`).set(bearer(x.c.token))).body.data.noShow).toBe(true);
    expect((await M.Vendor.findById(x.v.vendor._id)).vendorCancellationCount).toBe(0);

    const dispute = await api().post('/api/v1/support/tickets/no-show-dispute').set(bearer(x.c.token)).send({
      bookingId: x.id,
      message: 'I arrived at the property but the booking was incorrectly marked as a no-show.',
    });
    expect(dispute.status).toBe(201);
    expect(dispute.body.data).toMatchObject({ bookingId: x.id, category: 'booking', priority: 'high' });
  });
});
