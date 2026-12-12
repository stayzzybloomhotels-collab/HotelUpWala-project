import { describe, expect, it } from 'vitest';
import { createPromotion, updatePromotion } from '../../src/modules/vendors/validators/profile.validator.js';

const objectId = '507f1f77bcf86cd799439011';

describe('vendor promotion validators', () => {
  it('accepts a valid vendor-funded promotion scoped to owned property IDs', () => {
    const result = createPromotion.parse({
      code: 'WELCOME20',
      title: 'Welcome offer',
      discountType: 'percentage',
      value: 20,
      applicableHotels: [objectId],
      validFrom: '2026-12-11',
      validTill: '2026-12-31',
    });
    expect(result.code).toBe('WELCOME20');
    expect(result.applicableHotels).toEqual([objectId]);
  });

  it('rejects invalid percentage and reversed date ranges', () => {
    expect(() => createPromotion.parse({
      code: 'BAD',
      title: 'Bad offer',
      discountType: 'percentage',
      value: 101,
      applicableHotels: [objectId],
    })).toThrow();
    expect(() => createPromotion.parse({
      code: 'DATE',
      title: 'Date offer',
      discountType: 'flat',
      value: 500,
      applicableHotels: [objectId],
      validFrom: '2026-12-31',
      validTill: '2026-12-11',
    })).toThrow();
  });

  it('allows partial updates without exposing the immutable code', () => {
    expect(updatePromotion.parse({ active: false })).toEqual({ active: false });
    expect(() => updatePromotion.parse({ code: 'IMMUTABLE' })).toThrow();
  });
});
