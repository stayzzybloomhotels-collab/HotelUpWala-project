import { describe, expect, it } from 'vitest';
import { buildVendorRegisterPayload } from './registerPayload.js';

const values = {
  businessName: '  The Willow House ',
  email: ' owner@willow.com ',
  mobile: '9876543210 ',
  password: 'Secret123',
  businessEmail: '',
  businessMobile: '',
};

describe('buildVendorRegisterPayload', () => {
  it('uses the property name as the account name and sends no owner name', () => {
    const payload = buildVendorRegisterPayload(values);
    expect(payload).toMatchObject({
      name: 'The Willow House',
      businessName: 'The Willow House',
      email: 'owner@willow.com',
      mobile: '9876543210',
      acceptTerms: true,
    });
    expect(payload).not.toHaveProperty('ownerName');
  });

  it('drops empty optional business contacts', () => {
    const payload = buildVendorRegisterPayload(values);
    expect(payload.businessEmail).toBeUndefined();
    expect(payload.businessMobile).toBeUndefined();
  });

  it('keeps the account name within the API limit of 100 characters', () => {
    const payload = buildVendorRegisterPayload({ ...values, businessName: 'H'.repeat(140) });
    expect(payload.name).toHaveLength(100);
    expect(payload.businessName).toHaveLength(140);
  });
});