import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, loginAs, makeHotel, makeUser, makeVendor, M, startApp, stopApp } from '../helpers/index.js';

beforeAll(startApp);
afterAll(stopApp);

async function makeStaff(vendor, permissions, assignedHotels = []) {
  const user = await makeUser('vendor_staff', {
    vendorId: vendor.vendor._id,
    vendorPermissions: permissions,
    assignedHotels: assignedHotels.map((hotel) => hotel._id),
    emailVerified: true,
  });
  return { user, ...(await loginAs(user, 'vendor')) };
}

describe('Vendor owner-only payout actions', () => {
  it('denies payout requests and cancellation to staff with finance.view', async () => {
    const vendor = await makeVendor();
    const staff = await makeStaff(vendor, ['finance.view']);

    const request = await api()
      .post('/api/v1/vendor/finance/payouts')
      .set(bearer(staff.token))
      .send({ amount: 1000 });
    expect(request.status).toBe(403);
    expect(request.body.error.code).toBe('VENDOR_OWNER_REQUIRED');

    const payout = await M.Payout.create({
      payoutNumber: `TEST-${Date.now()}`,
      vendorId: vendor.vendor._id,
      amount: 1000,
      status: 'requested',
    });
    const cancel = await api()
      .post(`/api/v1/vendor/finance/payouts/${payout._id}/cancel`)
      .set(bearer(staff.token));
    expect(cancel.status).toBe(403);
    expect(cancel.body.error.code).toBe('VENDOR_OWNER_REQUIRED');
    expect((await M.Payout.findById(payout._id)).status).toBe('requested');
  });
});

describe('Vendor promotion property assignment', () => {
  it('hides promotions with unassigned hotels and blocks staff updates and deletion', async () => {
    const vendor = await makeVendor();
    const { hotel: assigned } = await makeHotel(vendor.vendor);
    const { hotel: unassigned } = await makeHotel(vendor.vendor);
    const staff = await makeStaff(vendor, ['marketing.manage'], [assigned]);
    const createPromotion = (code, applicableHotels) => api()
      .post('/api/v1/vendor/promotions')
      .set(bearer(vendor.token))
      .send({
        code,
        title: `Offer ${code}`,
        discountType: 'percentage',
        value: 10,
        applicableHotels: applicableHotels.map((hotel) => String(hotel._id)),
      });

    const assignedPromotion = await createPromotion('ASSIGNED10', [assigned]);
    const unassignedPromotion = await createPromotion('OTHER10', [unassigned]);
    const mixedPromotion = await createPromotion('MIXED10', [assigned, unassigned]);
    expect(assignedPromotion.status).toBe(201);
    expect(unassignedPromotion.status).toBe(201);
    expect(mixedPromotion.status).toBe(201);

    const list = await api().get('/api/v1/vendor/promotions').set(bearer(staff.token));
    expect(list.status).toBe(200);
    expect(list.body.data.map((promotion) => promotion.code)).toEqual(['ASSIGNED10']);

    const update = await api()
      .patch(`/api/v1/vendor/promotions/${unassignedPromotion.body.data._id}`)
      .set(bearer(staff.token))
      .send({ active: false });
    expect(update.status).toBe(403);
    expect(update.body.error.code).toBe('PROPERTY_ACCESS_DENIED');

    const remove = await api()
      .delete(`/api/v1/vendor/promotions/${mixedPromotion.body.data._id}`)
      .set(bearer(staff.token));
    expect(remove.status).toBe(403);
    expect(remove.body.error.code).toBe('PROPERTY_ACCESS_DENIED');

    const changeScope = await api()
      .patch(`/api/v1/vendor/promotions/${assignedPromotion.body.data._id}`)
      .set(bearer(staff.token))
      .send({ applicableHotels: [String(unassigned._id)] });
    expect(changeScope.status).toBe(403);
    expect(changeScope.body.error.code).toBe('PROPERTY_ACCESS_DENIED');
    expect(await M.Coupon.countDocuments({ _id: mixedPromotion.body.data._id })).toBe(1);
  });
});
