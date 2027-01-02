import { z } from 'zod';
import * as c from '../../../validators/common.js';
import { PERMISSIONS } from '../../../constants/index.js';

export const settingsBody = z.object({
  commissionDefaultPercent: z.number().min(0).max(100),
  taxSlabs: z.array(z.object({ upTo: z.number().positive().optional(), ratePercent: z.number().min(0).max(100) })).min(1).max(6),
  taxLabel: z.string().trim().max(20), holdMinutes: z.number().int().min(3).max(120), settlementDelayDays: z.number().int().min(0).max(30), minPayoutAmount: z.number().min(1).max(1_000_000),
  minRoomPrice: z.number().min(1).max(1_000_000), largePriceChangePercent: z.number().min(1).max(100),
  maxPercentageDiscount: z.number().min(1).max(50), vendorCancellationFlagThreshold: z.number().int().min(2).max(100),
  maxStayNights: z.number().int().min(1).max(365), maxAdvanceDays: z.number().int().min(1).max(730), maxRoomsPerBooking: z.number().int().min(1).max(50), inventoryHorizonDays: z.number().int().min(30).max(730),
  requireVerifiedContactToBook: z.boolean(), reviewAutoApprove: z.boolean(), reviewWindowDays: z.number().int().min(1).max(365),
  childPolicyText: z.string().trim().max(2000), extraBedPolicyText: z.string().trim().max(2000),
  contact: z.object({ phone: z.string().max(30), email: c.email, address: z.string().max(300) }).partial(),
}).partial().strict().refine((s) => Object.keys(s).length > 0, 'Nothing to update').refine((s) => {
  if (!s.taxSlabs) return true;
  const slabs = s.taxSlabs; const caps = slabs.slice(0, -1).map((x) => x.upTo);
  return slabs.at(-1).upTo === undefined && caps.every((x, i) => x !== undefined && (i === 0 || x > caps[i - 1]));
}, { message: 'taxSlabs: "upTo" must increase and the last slab must have no "upTo"', path: ['taxSlabs'] });
export const commissionBody = z.object({ percent: z.number().min(0).max(100) }).strict();
export const auditQuery = c.pageQuery.extend({ actorId: c.objectId.optional(), action: z.string().max(60).optional(), entityType: z.string().max(40).optional(), entityId: c.objectId.optional(), from: c.dateOnly.optional(), to: c.dateOnly.optional() }).strict();
const perms = z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length);
export const createAdminBody = z.object({ name: c.name, email: c.email, mobile: c.mobile.optional(), password: z.string().min(12, 'Admin passwords need at least 12 characters').max(72).refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Include letters and numbers'), permissions: perms, isSuperAdmin: z.boolean().optional() }).strict();
export const updateAdminBody = z.object({ name: c.name.optional(), permissions: perms.optional(), status: z.enum(['active', 'blocked', 'suspended']).optional(), isSuperAdmin: z.boolean().optional() }).strict().refine((b) => Object.keys(b).length > 0, 'Nothing to update');
export const userVerificationQuery = z.object({ email: c.email }).strict();
export const verifyUserEmailBody = z.object({
  email: c.email,
  reason: z.string().trim().min(10).max(500),
}).strict();
export const contactQuery = c.pageQuery.extend({ status: z.enum(['new', 'in_progress', 'resolved', 'spam']).optional() }).strict();
export const newsletterQuery = c.pageQuery.extend({ q: c.searchText.optional() }).strict();
export const contactUpdate = z.object({ status: z.enum(['new', 'in_progress', 'resolved', 'spam']).optional(), adminNote: z.string().max(500).optional() }).strict();
export const adminTicketQuery = c.pageQuery.extend({ status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(), priority: z.enum(['low', 'normal', 'high']).optional(), category: z.string().max(20).optional() }).strict();
export const ticketUpdateBody = z.object({ status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional(), priority: z.enum(['low', 'normal', 'high']).optional(), assignedTo: c.objectId.optional() }).strict();
export const broadcastBody = z.object({ audience: z.enum(['customer', 'vendor', 'all', 'users']), title: z.string().trim().min(3).max(120), message: z.string().trim().min(3).max(500), userIds: z.array(c.objectId).max(1000).optional() }).strict()
  .refine((b) => b.audience !== 'users' || b.userIds?.length, { message: 'userIds required', path: ['userIds'] });
