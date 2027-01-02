import { describe, expect, it } from 'vitest';
import { settingsBody } from '../../src/modules/admin/validators/system.validator.js';

describe('admin-configurable vendor limits', () => {
  it('accepts supported values and rejects prices or thresholds outside platform bounds', () => {
    expect(settingsBody.parse({
      minRoomPrice: 250,
      largePriceChangePercent: 30,
      maxPercentageDiscount: 50,
      vendorCancellationFlagThreshold: 3,
    })).toMatchObject({
      minRoomPrice: 250,
      largePriceChangePercent: 30,
      maxPercentageDiscount: 50,
      vendorCancellationFlagThreshold: 3,
    });
    expect(() => settingsBody.parse({ minRoomPrice: 0 })).toThrow();
    expect(() => settingsBody.parse({ largePriceChangePercent: 101 })).toThrow();
    expect(() => settingsBody.parse({ maxPercentageDiscount: 0 })).toThrow();
    expect(() => settingsBody.parse({ maxPercentageDiscount: 51 })).toThrow();
    expect(() => settingsBody.parse({ vendorCancellationFlagThreshold: 1 })).toThrow();
  });
});
