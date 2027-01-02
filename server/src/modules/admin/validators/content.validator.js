import { z } from 'zod';
import * as c from '../../../validators/common.js';
import { PROPERTY_TYPES } from '../../../constants/index.js';

const url = z.string().trim().max(300).refine((u) => /^(https?:\/\/|\/(?!\/))/i.test(u), 'Must be an http(s) URL or a site-relative path');
export const listQuery = c.pageQuery.extend({
  q: c.searchText.optional(),
  active: c.boolish.optional(),
  placement: z.enum(['hero', 'offer', 'promo', 'footer']).optional(),
  matchField: z.enum(['category', 'coupleFriendly', 'propertyType']).optional(),
}).strict();
const partial = (s) => s.partial();
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9-]{2,80}$/);

const categoryMatch = z.object({ field: z.enum(['category', 'coupleFriendly', 'propertyType']), value: z.string().max(60).optional() }).superRefine((match, ctx) => {
  if (match.field === 'propertyType' && !PROPERTY_TYPES.includes(match.value || '')) {
    ctx.addIssue({ code: 'custom', path: ['value'], message: 'Select an existing property type' });
  }
});
const category = z.object({ name: z.string().trim().min(2).max(60), slug: slug.optional(), icon: z.string().trim().max(60).optional(), description: z.string().max(300).optional(), match: categoryMatch.optional(), order: z.number().int().optional(), active: z.boolean().optional() }).strict();
const amenity = z.object({ name: z.string().trim().min(2).max(60), slug: slug.optional(), icon: z.string().trim().max(60).optional(), group: z.enum(['hotel', 'room', 'both']).optional(), type: z.string().trim().min(2).max(40).optional(), filterable: z.boolean().optional(), order: z.number().int().optional(), active: z.boolean().optional() }).strict();
const city = z.object({ name: z.string().trim().min(2).max(80), state: z.string().trim().max(80).optional(), country: z.string().trim().max(60).optional(), description: z.string().max(300).optional(), popular: z.boolean().optional(), order: z.number().int().optional(), active: z.boolean().optional() }).strict();
const banner = z.object({ title: z.string().trim().min(2).max(120), subtitle: z.string().max(200).optional(), buttonText: z.string().trim().max(40).optional(), linkUrl: url.optional(), placement: z.enum(['hero', 'offer', 'promo', 'footer']).optional(), couponCode: z.string().trim().toUpperCase().max(24).optional(), startsAt: z.coerce.date().optional(), endsAt: z.coerce.date().optional(), order: z.number().int().optional(), active: z.boolean().optional() }).strict();
const faq = z.object({ question: z.string().trim().min(5).max(300), answer: z.string().trim().min(2).max(3000), category: z.string().trim().max(40).optional(), order: z.number().int().optional(), active: z.boolean().optional() }).strict();
const cms = z.object({ slug: slug.optional(), title: z.string().trim().min(2).max(150), content: z.string().max(100_000).optional(), heroTitle: z.string().trim().max(150).optional(), heroSubtitle: z.string().trim().max(300).optional(), heroIntervalMs: z.number().int().min(2500).max(15000).optional(), sections: z.array(z.object({ key: z.string().max(60), title: z.string().max(150).optional(), body: z.string().max(20_000).optional(), items: z.array(z.string().max(300)).max(30).optional(), order: z.number().int().optional(), visible: z.boolean().optional(), icon: z.string().max(40).optional() })).max(30).optional(), metaTitle: z.string().max(70).optional(), metaDescription: z.string().max(170).optional(), published: z.boolean().optional(), isDemoContent: z.boolean().optional() }).strict();
// The admin form sends a plain date: an offer must stay live until the END of that day in India.
const expiryDate = z.preprocess((v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T23:59:59+05:30` : v), z.coerce.date());
// The website hides offers whose text shows a different percentage, so reject them here with a clear message.
const textMatchesDiscount = (x) => [...`${x.title || ''} ${x.description || ''}`.matchAll(/(\d+(?:\.\d+)?)\s*%/g)]
  .every((m) => x.discountType !== 'flat' && (x.value === undefined || Number(m[1]) === x.value));
const mismatch = { message: 'The % written in the title or description must match the discount type and value', path: ['title'] };
const couponShape = {
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, '3-24 chars: A-Z, 0-9, _ or -'), title: z.string().max(100).optional(), description: z.string().max(300).optional(),
  discountType: z.enum(['percentage', 'flat']), value: z.number().positive(), maxDiscount: z.number().positive().optional(), minBookingAmount: z.number().min(0).optional(),
  validFrom: z.coerce.date().optional(), validTill: expiryDate.optional(), usageLimit: z.number().int().min(1).optional(), perUserLimit: z.number().int().min(1).max(100).optional(),
  firstBookingOnly: z.boolean().optional(), weekendOnly: z.boolean().optional(), applicableHotels: z.array(c.objectId).max(200).optional(), applicableCities: z.array(z.string().max(80)).max(50).optional(),
  fundedBy: z.enum(['platform', 'vendor']).optional(), isPublic: z.boolean().optional(), active: z.boolean().optional(),
};
const coupon = z.object(couponShape).strict()
  .refine(textMatchesDiscount, mismatch)
  .refine((x) => x.discountType !== 'percentage' || x.value <= 100, { message: 'Percentage cannot exceed 100', path: ['value'] })
  .refine((x) => !x.validFrom || !x.validTill || x.validTill > x.validFrom, { message: 'validTill must be after validFrom', path: ['validTill'] });
// the code is immutable after creation (it is referenced by booking snapshots and customer habits)
const couponUpdate = z.object(Object.fromEntries(Object.entries(couponShape).filter(([k]) => k !== 'code').map(([k, sc]) => [k, sc.optional()]))).strict()
  .refine(textMatchesDiscount, mismatch);

export const schemas = {
  category: { create: category, update: partial(category) }, amenity: { create: amenity, update: partial(amenity) }, city: { create: city, update: partial(city) },
  banner: { create: banner, update: partial(banner) }, faq: { create: faq, update: partial(faq) }, cms: { create: cms, update: partial(cms) },
  coupon: { create: coupon, update: couponUpdate },
};