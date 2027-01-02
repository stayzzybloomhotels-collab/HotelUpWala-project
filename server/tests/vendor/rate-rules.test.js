import { describe, expect, it } from 'vitest';
import {
  assertCompareAtPrice,
  assertMinimumRoomPrice,
  assertPriceChangeWithinLimit,
  exceedsPriceChangeLimit,
} from '../../src/utils/rateRules.js';

const settings = { minRoomPrice: 100, largePriceChangePercent: 30 };

describe('vendor rate rules', () => {
  it('enforces the configured minimum nightly price', () => {
    expect(() => assertMinimumRoomPrice(99, settings)).toThrow('at least ₹100');
    expect(() => assertMinimumRoomPrice(100, settings)).not.toThrow();
  });

  it('requires review only when the absolute price change exceeds the configured threshold', () => {
    expect(exceedsPriceChangeLimit(1000, 1300, settings)).toBe(false);
    expect(exceedsPriceChangeLimit(1000, 1301, settings)).toBe(true);
    expect(exceedsPriceChangeLimit(1000, 700, settings)).toBe(false);
    expect(exceedsPriceChangeLimit(1000, 699, settings)).toBe(true);
    expect(() => assertPriceChangeWithinLimit(1000, 1301, settings)).toThrow('requires admin approval');
  });

  it('requires compare-at prices to be higher than the base price', () => {
    expect(() => assertCompareAtPrice(1000, 1000)).toThrow('higher than the base price');
    expect(() => assertCompareAtPrice(1001, 1000)).not.toThrow();
  });
});
