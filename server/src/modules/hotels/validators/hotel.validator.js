import { z } from 'zod';
import * as c from '../../../validators/common.js';
import { PROPERTY_TYPES, MEAL_PLANS } from '../../../constants/index.js';
import { normalizeRoomGuestParty, roomGuestPartyIssues } from '../../../utils/roomGuests.js';

const roomGuestSchema = z.object({
  adults: z.number().int().min(1).max(3),
  children: z.number().int().min(0).max(2),
}).strict();
const roomGuestsQuery = z.string().transform((value, ctx) => {
  try {
    return JSON.parse(value);
  } catch {
    ctx.addIssue({ code: 'custom', message: 'Room-wise guests must be valid JSON' });
    return z.NEVER;
  }
}).pipe(z.array(roomGuestSchema).max(2)).optional();
const withRoomGuestParty = (schema) => schema
  .superRefine((party, ctx) => {
    roomGuestPartyIssues(party).forEach((issue) => ctx.addIssue({ code: 'custom', ...issue }));
  })
  .transform(normalizeRoomGuestParty);

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm (24h)');
const rule = z.object({ hoursBeforeCheckIn: z.number().min(0).max(24 * 60), refundPercent: z.number().min(0).max(100) });
export const cancellationPolicy = z.object({
  type: z.enum(['free', 'moderate', 'strict', 'non_refundable', 'custom']),
  rules: z.array(rule).min(1).max(8).optional(), description: z.string().trim().max(500).optional(),
}).refine((p) => p.type !== 'custom' || (p.rules && p.rules.length), 'Custom policies need at least one rule');

const hotelBase = {
  hotelName: z.string().trim().min(2).max(150),
  description: z.string().trim().max(5000).optional(),
  highlights: z.array(z.string().trim().min(1).max(120)).max(10).optional(),
  category: c.objectId,
  propertyType: z.enum(PROPERTY_TYPES).optional(),
  address: z.object({ line1: z.string().trim().min(3).max(200), line2: z.string().trim().max(200).optional(), locality: z.string().trim().max(100).optional() }),
  city: z.string().trim().min(2).max(80), state: z.string().trim().min(2).max(80), country: z.string().trim().max(60).optional(),
  postalCode: z.string().trim().regex(/^\d{6}$/, 'Enter a 6-digit PIN code').optional(),
  latitude: z.coerce.number().min(-90).max(90).optional(), longitude: z.coerce.number().min(-180).max(180).optional(),
  starRating: z.coerce.number().int().min(1).max(5),
  amenities: z.array(c.objectId).max(60).optional(), facilities: z.array(z.string().trim().min(1).max(100)).max(40).optional(),
  checkInTime: time.optional(), checkOutTime: time.optional(),
  policies: z.object({ idRequired: z.boolean(), petsAllowed: z.boolean(), smokingAllowed: z.boolean(), childPolicy: z.string().max(500), extraBedPolicy: z.string().max(500), other: z.array(z.string().max(200)).max(15) }).partial().optional(),
  cancellationPolicy: cancellationPolicy.optional(),
  contact: z.object({ phone: z.string().trim().max(20), email: c.email, website: z.string().trim().url().max(200) }).partial().optional(),
  instantBooking: z.boolean().optional(), coupleFriendly: z.boolean().optional(),
};
export const createHotel = z.object(hotelBase).strict();
export const updateHotel = z.object(hotelBase).partial().strict();
export const hotelListQuery = c.pageQuery.extend({
  status: z.enum(['draft', 'pending', 'approved', 'rejected', 'suspended']).optional(),
  q: c.searchText.optional(),
  hotelId: c.objectId.optional(),
}).strict();

export const roomBase = {
  roomName: z.string().trim().min(2).max(120), roomDescription: z.string().trim().max(2000).optional(), bedType: z.string().trim().max(80).optional(),
  maxAdults: z.coerce.number().int().min(1).max(20), maxChildren: z.coerce.number().int().min(0).max(20).default(0), maxGuests: z.coerce.number().int().min(1).max(30),
  baseOccupancy: z.coerce.number().int().min(1).max(30).optional(), roomSize: z.string().trim().max(40).optional(),
  totalRooms: z.coerce.number().int().min(1).max(500), basePrice: z.coerce.number().min(0).max(1000000), compareAtPrice: z.coerce.number().min(0).max(1000000).optional(),
  extraGuestPrice: z.coerce.number().min(0).max(100000).optional(), amenities: z.array(c.objectId).max(60).optional(),
  mealPlan: z.enum(MEAL_PLANS).optional(), cancellationPolicy: cancellationPolicy.optional(), active: z.boolean().optional(),
};
export const createRoom = z.object(roomBase).strict().refine((r) => r.maxGuests >= r.maxAdults, { message: 'maxGuests cannot be lower than maxAdults', path: ['maxGuests'] });
export const updateRoom = z.object({ ...Object.fromEntries(Object.entries(roomBase).map(([k, v]) => [k, v.optional()])), syncInventory: z.boolean().optional() }).strict();

export const hotelIdParam = z.object({ hotelId: c.objectId });
export const idAndImage = z.object({ id: c.objectId, imageId: c.objectId });
export const imageOrder = z.object({ order: z.array(c.objectId).min(1).max(30).optional(), primaryImageId: c.objectId.optional() });

const stayFields = {
  checkIn: c.dateOnly.optional(), checkOut: c.dateOnly.optional(),
  adults: z.coerce.number().int().min(1).max(6).optional(),
  children: z.coerce.number().int().min(0).max(4).optional(),
  rooms: z.coerce.number().int().min(1).max(2).optional(),
  roomGuests: roomGuestsQuery,
};
export const searchQuery = withRoomGuestParty(z.object({
  ...stayFields,
  city: z.string().trim().max(80).optional(), q: c.searchText.optional(),
  minPrice: z.coerce.number().min(0).optional(), maxPrice: z.coerce.number().min(0).optional(),
  stars: c.csvList.optional(), minStars: z.coerce.number().int().min(1).max(5).optional(),
  amenities: c.csvList.optional(), propertyType: c.csvList.optional(), category: z.string().trim().max(60).optional(),
  minRating: z.coerce.number().min(0).max(10).optional(), freeCancellation: c.boolish.optional(), coupleFriendly: c.boolish.optional(),
  sort: z.enum(['recommended', 'price_asc', 'price_desc', 'rating', 'reviews', 'newest']).default('recommended'),
  page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(50).default(12),
}).strict()).refine((q) => (!q.checkIn) === (!q.checkOut), { message: 'Provide both checkIn and checkOut', path: ['checkOut'] });
export const detailQuery = withRoomGuestParty(z.object({ ...stayFields }).strict());
export const hotelParam = z.object({ idOrSlug: z.string().trim().min(2).max(160) });
