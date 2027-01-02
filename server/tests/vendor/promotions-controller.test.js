import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api, bearer, makeAdmin, makeHotel, makeVendor, M, startApp, stopApp } from '../helpers/index.js';
import { clearSettingsCache } from '../../src/services/settingsService.js';

beforeAll(startApp);
afterAll(stopApp);

describe('vendor promotion discount limits', () => {
  it('uses the admin-configured percentage cap and still permits pausing an existing offer', async () => {
    const admin = await makeAdmin();
    const vendor = await makeVendor();
    const { hotel } = await makeHotel(vendor.vendor);
    try {
      const config = await api()
        .patch('/api/v1/admin/settings')
        .set(bearer(admin.token))
        .send({ maxPercentageDiscount: 40 });
      expect(config.status).toBe(200);

      const create = (code, value) => api()
        .post('/api/v1/vendor/promotions')
        .set(bearer(vendor.token))
        .send({
          code,
          title: 'Configured discount',
          discountType: 'percentage',
          value,
          applicableHotels: [String(hotel._id)],
        });
      expect((await create('TOOHIGH', 41)).status).toBe(400);

      const accepted = await create('CAP40', 40);
      expect(accepted.status).toBe(201);
      const id = accepted.body.data._id;
      const overLimitUpdate = await api()
        .patch(`/api/v1/vendor/promotions/${id}`)
        .set(bearer(vendor.token))
        .send({ value: 41 });
      expect(overLimitUpdate.status).toBe(400);

      const paused = await api()
        .patch(`/api/v1/vendor/promotions/${id}`)
        .set(bearer(vendor.token))
        .send({ active: false });
      expect(paused.status).toBe(200);
      expect(paused.body.data.active).toBe(false);
    } finally {
      await M.Settings.deleteMany({ key: 'platform' });
      clearSettingsCache();
    }
  });
});
