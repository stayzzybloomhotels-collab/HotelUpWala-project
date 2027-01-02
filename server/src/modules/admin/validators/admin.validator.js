import { z } from "zod";
import * as c from "../../../validators/common.js";
import { VENDOR_STATUS, KYC_STATUS, HOTEL_STATUS } from "../../../constants/index.js";
import { hotelBase } from '../../hotels/validators/hotel.validator.js';

const reason = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please give a reason (min 5 characters)")
    .max(500),
});
export const reasonBody = reason;
export const vendorList = c.pageQuery.extend({
  q: c.searchText.optional(),
  status: z.enum(Object.values(VENDOR_STATUS)).optional(),
  kycStatus: z.enum(Object.values(KYC_STATUS)).optional(),
});
export const approveVendorBody = z
  .object({ verifyKyc: z.boolean().optional() })
  .default({});
export const kycReviewBody = z
  .object({
    status: z.enum(["verified", "rejected"]),
    remarks: z.string().trim().max(500).optional(),
    documents: z
      .array(
        z.object({
          id: c.objectId,
          status: z.enum(["verified", "rejected"]),
          remarks: z.string().trim().max(300).optional(),
        }),
      )
      .max(20)
      .optional(),
  })
  .refine((b) => b.status === "verified" || b.remarks, {
    message: "Remarks are required when rejecting KYC",
    path: ["remarks"],
  });
export const docParams = z.object({ id: c.objectId, docId: c.objectId });
export const profileChangeParams = z.object({ id: c.objectId, requestId: c.objectId });
export const profileChangeDecisionParams = profileChangeParams.extend({ decision: z.enum(['approve', 'reject']) });
export const profileChangeDecisionBody = z.object({ reason: z.string().trim().min(5).max(500).optional() }).strict();
export const commissionBody = z
  .object({
    mode: z.enum(["default", "custom"]),
    percent: z.number().min(0).max(100).optional(),
  })
  .refine((b) => b.mode === "default" || b.percent !== undefined, {
    message: "percent is required for custom commission",
    path: ["percent"],
  });
export const hotelList = c.pageQuery.extend({
  q: c.searchText.optional(),
  status: z.enum(Object.values(HOTEL_STATUS)).optional(),
  city: z.string().trim().max(80).optional(),
  vendorId: c.objectId.optional(),
  featured: c.boolish.optional(),
  reviewFlag: c.boolish.optional(),
});
export const adminHotelUpdate = z.object({
  ...hotelBase,
  address: hotelBase.address.partial().optional(),
}).partial().strict().refine((body) => Object.keys(body).length > 0, 'At least one field is required');
export const changeRequestParams = z.object({
  id: c.objectId,
  requestId: c.objectId,
  decision: z.enum(['approve', 'reject']),
});
export const hotelPolicyVersionParams = z.object({
  id: c.objectId,
  version: z.coerce.number().int().positive(),
});
export const featureBody = z.object({ featured: z.boolean(), order: z.number().int().min(0).optional() }).strict();
export const visibilityBody = z.object({ visible: z.boolean() });
