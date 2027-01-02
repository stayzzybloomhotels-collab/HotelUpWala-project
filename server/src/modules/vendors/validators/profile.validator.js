import { z } from 'zod';
import * as c from '../../../validators/common.js';
import { VENDOR_STAFF_PERMISSIONS } from '../../../constants/index.js';

export const customerProfile = z.object({
  name: c.name.optional(), email: c.email.optional(), mobile: c.mobile.optional(),
  address: c.address.partial().optional(),
}).strict();

export const kycDetails = z.object({
  GSTIN: z.string().trim().toUpperCase().regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/, 'Invalid GSTIN').optional(),
  pan: z.object({ nameOnPan: z.string().trim().min(2).max(100), number: z.string().trim().toUpperCase().regex(/^[A-Z]{5}\d{4}[A-Z]$/, 'Invalid PAN') }).optional(),
  bank: z.object({
    accountHolderName: z.string().trim().min(2).max(100),
    accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Account number must be 9-18 digits'),
    ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC'),
    bankName: z.string().trim().min(2).max(100), branch: z.string().trim().max(100).optional(), upiId: z.string().trim().max(100).optional(),
  }).optional(),
}).strict();
export const bankChangeRequest = z.object({
  accountHolderName: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Account number must be 9-18 digits'),
  ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC'),
  bankName: z.string().trim().min(2).max(100),
  branch: z.string().trim().max(100).optional(),
  upiId: z.string().trim().max(100).optional(),
}).strict();
export const bankChangeRequestParams = z.object({ requestId: c.objectId }).strict();

export const vendorProfile = z.object({
  ownerName: z.string().trim().min(2).max(100).optional(), businessMobile: c.mobile.optional(), businessEmail: c.email.optional(), about: z.string().trim().max(1500).optional(),
  businessAddress: z.object({ line1: z.string().trim().max(200), line2: z.string().trim().max(200).optional(), city: z.string().trim().max(80), state: z.string().trim().max(80), postalCode: z.string().trim().max(10) }).partial().optional(),
}).strict();

export const staffCreate = z.object({
  name: c.name,
  email: c.email,
  mobile: c.mobile.optional(),
  password: c.password,
  permissions: z.array(z.enum(VENDOR_STAFF_PERMISSIONS)).max(VENDOR_STAFF_PERMISSIONS.length).default([]),
  assignedHotels: z.array(c.objectId).max(200).default([]),
}).strict();

export const staffUpdate = z.object({
  status: z.enum(['active', 'blocked', 'suspended']).optional(),
  permissions: z.array(z.enum(VENDOR_STAFF_PERMISSIONS)).max(VENDOR_STAFF_PERMISSIONS.length).optional(),
  assignedHotels: z.array(c.objectId).max(200).optional(),
}).strict();

const promotionFields = {
  title: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).optional(),
  discountType: z.enum(['percentage', 'flat']),
  value: z.number().positive().max(1000000),
  maxDiscount: z.number().positive().max(1000000).optional(),
  minBookingAmount: z.number().min(0).max(10000000).optional(),
  validFrom: z.coerce.date().optional(),
  validTill: z.coerce.date().optional(),
  usageLimit: z.number().int().min(1).max(1000000).optional(),
  perUserLimit: z.number().int().min(1).max(100).optional(),
  firstBookingOnly: z.boolean().optional(),
  weekendOnly: z.boolean().optional(),
  applicableHotels: z.array(c.objectId).min(1).max(200),
  isPublic: z.boolean().optional(),
  active: z.boolean().optional(),
};
export const createPromotion = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/),
  ...promotionFields,
}).strict()
  .refine((x) => x.discountType !== 'percentage' || x.value <= 100, { message: 'Percentage cannot exceed 100', path: ['value'] })
  .refine((x) => !x.validFrom || !x.validTill || x.validTill > x.validFrom, { message: 'validTill must be after validFrom', path: ['validTill'] });
export const updatePromotion = z.object({
  ...Object.fromEntries(Object.entries(promotionFields).map(([key, schema]) => [key, schema.optional()])),
}).strict()
  .refine((x) => x.discountType !== 'percentage' || x.value === undefined || x.value <= 100, { message: 'Percentage cannot exceed 100', path: ['value'] })
  .refine((x) => !x.validFrom || !x.validTill || x.validTill > x.validFrom, { message: 'validTill must be after validFrom', path: ['validTill'] });
