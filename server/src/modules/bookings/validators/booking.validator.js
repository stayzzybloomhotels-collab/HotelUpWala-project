import { z } from 'zod';
import * as c from '../../../validators/common.js';
import { normalizeRoomGuestParty, roomGuestPartyIssues } from '../../../utils/roomGuests.js';

const roomGuestSchema = z.object({
  adults: z.number().int().min(1).max(3),
  children: z.number().int().min(0).max(2),
}).strict();
const stay = {
  hotelId: c.objectId, roomId: c.objectId, checkIn: c.dateOnly, checkOut: c.dateOnly,
  rooms: z.number().int().min(1).max(2).optional(),
  adults: z.number().int().min(1).max(6).optional(),
  children: z.number().int().min(0).max(4).optional(),
  roomGuests: z.array(roomGuestSchema).max(2).optional(),
  couponCode: z.string().trim().toUpperCase().max(24).optional(),
};
const withRoomGuestParty = (schema) => schema
  .superRefine((party, ctx) => {
    roomGuestPartyIssues(party).forEach((issue) => ctx.addIssue({ code: 'custom', ...issue }));
  })
  .transform(normalizeRoomGuestParty);
export const quoteBody = withRoomGuestParty(z.object(stay).strict());
export const publicQuoteBody = withRoomGuestParty(z.object({
  hotelId: stay.hotelId, roomId: stay.roomId, checkIn: stay.checkIn, checkOut: stay.checkOut,
  rooms: stay.rooms, adults: stay.adults, children: stay.children, roomGuests: stay.roomGuests,
}).strict());
export const couponValidateBody = withRoomGuestParty(z.object(stay).strict());
export const createBookingBody = withRoomGuestParty(z.object({
  ...stay,
  guests: z.array(z.object({ name: c.name, type: z.enum(['adult', 'child']).default('adult'), age: z.number().int().min(0).max(120).optional() })).max(30).optional(),
  primaryGuest: z.object({ name: c.name, email: c.email, mobile: c.mobile }).optional(),
  specialRequests: z.string().trim().max(500).optional(), arrivalTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
}).strict());
export const listBookingsQuery = c.pageQuery.extend({ status: z.enum(['upcoming', 'completed', 'cancelled', 'pending_payment', 'all']).default('all') }).strict();
export const cancelBody = z.object({ reason: z.string().trim().min(3, 'Please tell us why').max(300) }).strict();
export const cancelRequestBody = z.object({ reason: z.string().trim().min(10).max(500) }).strict();
export const idempotencyHeader = z.string().trim().min(8).max(100);

export const orderBody = z.object({ bookingId: c.objectId }).strict();
export const verifyBody = z.object({ razorpay_order_id: z.string().min(5).max(80), razorpay_payment_id: z.string().min(5).max(80), razorpay_signature: z.string().min(10).max(200) }).strict();
export const failureBody = z.object({ orderId: z.string().min(5).max(80), reason: z.string().max(300).optional() }).strict();
export const mockCheckoutBody = z.object({ orderId: z.string().min(5).max(80), outcome: z.enum(['captured', 'failed']).default('captured'), method: z.enum(['upi', 'card', 'netbanking', 'wallet']).default('upi') }).strict();

export const vendorBookingList = c.pageQuery.extend({
  status: z.enum(['payment_pending', 'pending', 'confirmed', 'cancelled', 'completed', 'failed', 'refund_pending', 'refunded', 'expired']).optional(),
  hotelId: c.objectId.optional(), from: c.dateOnly.optional(), to: c.dateOnly.optional(), q: c.searchText.optional(), cancellationRequests: c.boolish.optional(),
  paymentStatus: z.enum(['unpaid', 'pending', 'paid', 'failed', 'refunded', 'partially_refunded']).optional(),
  todayCheckIn: c.boolish.optional(), todayCheckOut: c.boolish.optional(), currentlyStaying: c.boolish.optional(),
  upcomingCheckOut: c.boolish.optional(),
}).strict();
export const vendorDashboardQuery = z.object({
  hotelId: c.objectId.optional(),
  from: c.dateOnly.optional(),
  to: c.dateOnly.optional(),
}).strict().refine(
  (query) => !query.from || !query.to || query.from <= query.to,
  { message: 'to must be on or after from', path: ['to'] }
);
export const vendorAnalyticsQuery = vendorDashboardQuery;
export const vendorReason = z.object({ reason: z.string().trim().min(3).max(300) }).strict();
export const payoutRequestBody = z.object({ amount: z.number().positive().max(10_000_000), note: z.string().trim().max(300).optional() }).strict();
export const rangeQuery = z.object({ from: c.dateOnly.optional(), to: c.dateOnly.optional(), format: z.enum(['json', 'csv']).default('json') }).strict();
export const ledgerQuery = c.pageQuery.extend({ type: z.string().max(40).optional(), from: c.dateOnly.optional(), to: c.dateOnly.optional() }).strict();
export const financeSummaryQuery = z.object({ hotelId: c.objectId.optional() }).strict();
