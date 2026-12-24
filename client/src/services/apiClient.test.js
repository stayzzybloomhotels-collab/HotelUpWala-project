import axios from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adminApi,
  getAccessToken,
  refreshAudienceSession,
  setAccessToken,
  setSessionExpiredHandler,
} from './apiClient.js';
import { adminService } from './adminService.js';

const originalAdapter = adminApi.defaults.adapter;

describe('refreshAudienceSession', () => {
  afterEach(() => {
    setAccessToken('admin', null);
    setAccessToken('vendor', null);
    setAccessToken('customer', null);
    setSessionExpiredHandler('admin', null);
    setSessionExpiredHandler('vendor', null);
    setSessionExpiredHandler('customer', null);
    adminApi.defaults.adapter = originalAdapter;
    vi.restoreAllMocks();
  });

  it('shares one in-flight refresh between concurrent callers', async () => {
    let resolveRefresh;
    const response = { data: { data: { accessToken: 'fresh-admin-token', user: { role: 'admin' } } } };
    vi.spyOn(axios, 'post').mockImplementation(
      () => new Promise((resolve) => {
        resolveRefresh = resolve;
      })
    );

    const first = refreshAudienceSession('admin');
    const second = refreshAudienceSession('admin');

    expect(axios.post).toHaveBeenCalledTimes(1);
    resolveRefresh(response);

    await expect(Promise.all([first, second])).resolves.toEqual([
      response.data.data,
      response.data.data,
    ]);
    expect(getAccessToken('admin')).toBe('fresh-admin-token');
  });

  it('preserves the session when refresh fails from a network timeout', async () => {
    const handler = vi.fn();
    const timeoutError = Object.assign(new Error('timeout of 25000ms exceeded'), {
      code: 'ECONNABORTED',
    });
    setAccessToken('vendor', 'existing-vendor-token');
    setSessionExpiredHandler('vendor', handler);
    vi.spyOn(axios, 'post').mockRejectedValue(timeoutError);

    await expect(refreshAudienceSession('vendor')).rejects.toMatchObject({
      message: 'This request is taking longer than expected. Please try again.',
    });

    expect(getAccessToken('vendor')).toBe('existing-vendor-token');
    expect(handler).not.toHaveBeenCalled();
  });

  it('replaces raw Axios timeout text with a retryable message', async () => {
    adminApi.defaults.adapter = vi.fn().mockRejectedValue(Object.assign(
      new Error('timeout of 25000ms exceeded'),
      { code: 'ECONNABORTED' }
    ));

    await expect(adminApi.get('/admin/dashboard')).rejects.toMatchObject({
      message: 'This request is taking longer than expected. Please try again.',
    });
  });

  it('attaches the admin bearer token to every hotel moderation request', async () => {
    const adapter = vi.fn(async (config) => ({
      data: { success: true, data: {} },
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }));
    adminApi.defaults.adapter = adapter;
    setAccessToken('customer', 'customer-token');
    setAccessToken('vendor', 'vendor-token');
    setAccessToken('admin', 'admin-token');

    await Promise.all([
      adminService.approveHotel('hotel-id'),
      adminService.rejectHotel('hotel-id', 'reason'),
      adminService.suspendHotel('hotel-id', 'reason'),
      adminService.reactivateHotel('hotel-id'),
      adminService.setHotelFeatured('hotel-id', true),
      adminService.setHotelFeatured('hotel-id', false),
      adminService.setHotelFeatured('hotel-id', true, 2),
      adminService.setHotelPublicVisibility('hotel-id', false),
      adminService.setHotelPublicVisibility('hotel-id', true),
      adminService.clearHotelReviewFlag('hotel-id'),
    ]);

    expect(adapter).toHaveBeenCalledTimes(10);
    for (const [config] of adapter.mock.calls) {
      expect(config.headers.get('Authorization')).toBe('Bearer admin-token');
    }
    expect(adapter.mock.calls.map(([config]) => `${config.method} ${config.url}`)).toEqual([
      'post /admin/hotels/hotel-id/approve',
      'post /admin/hotels/hotel-id/reject',
      'post /admin/hotels/hotel-id/suspend',
      'post /admin/hotels/hotel-id/reactivate',
      'patch /admin/hotels/hotel-id/featured',
      'patch /admin/hotels/hotel-id/featured',
      'patch /admin/hotels/hotel-id/featured',
      'patch /admin/hotels/hotel-id/visibility',
      'patch /admin/hotels/hotel-id/visibility',
      'post /admin/hotels/hotel-id/clear-review-flag',
    ]);
  });
});
