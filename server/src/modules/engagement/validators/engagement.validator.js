import { z } from 'zod';
import * as c from '../../../validators/common.js';
export const wishlistParam = z.object({ hotelId: c.objectId });
export const pageOnly = c.pageQuery.strict();
export const reviewBody = z.object({
  bookingId: c.objectId, rating: z.number().int().min(1).max(5), title: z.string().trim().max(120).optional(), comment: z.string().trim().min(10, 'Please write at least 10 characters').max(2000),
  subRatings: z.object({ cleanliness: z.number().int().min(1).max(5), service: z.number().int().min(1).max(5), location: z.number().int().min(1).max(5), value: z.number().int().min(1).max(5) }).partial().optional(),
}).strict();
export const vendorReviewQuery = c.pageQuery.extend({ hotelId: c.objectId.optional() }).strict();
export const replyBody = z.object({ text: z.string().trim().min(2).max(1000) }).strict();
export const moderateBody = z.object({ note: z.string().trim().max(300).optional() }).strict().default({});
export const adminReviewQuery = c.pageQuery.extend({ status: z.enum(['pending', 'approved', 'rejected']).optional() }).strict();
export const notificationQuery = c.pageQuery.extend({
  unread: c.boolish.optional(),
  hotelId: c.objectId.optional(),
  from: c.dateOnly.optional(),
  to: c.dateOnly.optional(),
}).strict().refine(
  (query) => !query.from || !query.to || query.from <= query.to,
  { message: 'to must be on or after from', path: ['to'] }
);
export const ticketBody = z.object({ subject: z.string().trim().min(5).max(150), message: z.string().trim().min(10).max(3000), category: z.enum(['booking', 'payment', 'refund', 'property', 'account', 'payout', 'other']).default('other'), priority: z.enum(['low', 'normal', 'high']).optional(), bookingId: c.objectId.optional(), hotelId: c.objectId.optional() }).strict();
export const noShowDisputeBody = z.object({ bookingId: c.objectId, message: z.string().trim().min(10).max(3000) }).strict();
export const ticketQuery = c.pageQuery.extend({ status: z.enum(['open', 'in_progress', 'resolved', 'closed']).optional() }).strict();
export const messageBody = z.object({ message: z.string().trim().min(2).max(3000) }).strict();
