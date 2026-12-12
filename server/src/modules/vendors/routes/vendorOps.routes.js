import { Router } from 'express';
import { validate } from '../../../middlewares/validate.js';
import { vendorGuard, approvedVendorGuard } from '../../../middlewares/auth.js';
import * as b from '../../bookings/controllers/vendorBooking.controller.js';
import * as f from '../../payouts/controllers/vendorFinance.controller.js';
import * as v from '../../bookings/validators/booking.validator.js';
import * as pv from '../validators/profile.validator.js';
import * as promotions from '../controllers/vendorPromotion.controller.js';
import { idParam, pageQuery, boolish, searchText, objectId } from '../../../validators/common.js';

const r = Router();
r.get('/dashboard', ...vendorGuard, validate({ query: v.vendorDashboardQuery }), b.dashboard);
r.get('/analytics', ...vendorGuard, validate({ query: v.vendorAnalyticsQuery }), b.analytics);
r.get('/bookings', ...vendorGuard, validate({ query: v.vendorBookingList }), b.list);
r.get('/bookings/:id', ...vendorGuard, validate({ params: idParam }), b.detail);
r.get('/bookings/:id/invoice', ...vendorGuard, validate({ params: idParam }), b.invoice);
r.post('/bookings/:id/accept', ...approvedVendorGuard, validate({ params: idParam }), b.decide(true));
r.post('/bookings/:id/reject', ...approvedVendorGuard, validate({ params: idParam, body: v.vendorReason }), b.decide(false));
r.post('/bookings/:id/check-in', ...approvedVendorGuard, validate({ params: idParam }), b.checkIn);
r.post('/bookings/:id/check-out', ...approvedVendorGuard, validate({ params: idParam }), b.checkOut);
r.post('/bookings/:id/no-show', ...approvedVendorGuard, validate({ params: idParam }), b.noShow);
r.post('/bookings/:id/cancel', ...approvedVendorGuard, validate({ params: idParam, body: v.vendorReason }), b.cancel);

r.get('/promotions', ...vendorGuard, validate({ query: pageQuery.extend({ active: boolish.optional(), q: searchText.optional() }).strict() }), promotions.list);
r.post('/promotions', ...approvedVendorGuard, validate({ body: pv.createPromotion }), promotions.create);
r.patch('/promotions/:id', ...approvedVendorGuard, validate({ params: idParam, body: pv.updatePromotion }), promotions.update);
r.delete('/promotions/:id', ...approvedVendorGuard, validate({ params: idParam }), promotions.remove);

r.get('/finance/summary', ...vendorGuard, validate({ query: v.financeSummaryQuery }), f.summary);
r.get('/finance/transactions', ...vendorGuard, validate({ query: v.ledgerQuery.extend({ hotelId: objectId.optional() }) }), f.transactions);
r.get('/finance/statement', ...vendorGuard, validate({ query: v.rangeQuery.extend({ hotelId: objectId.optional() }) }), f.statement);
r.get('/finance/payouts', ...vendorGuard, validate({ query: pageQuery }), f.listPayouts);
r.post('/finance/payouts', ...approvedVendorGuard, validate({ body: v.payoutRequestBody }), f.requestPayout);
r.post('/finance/payouts/:id/cancel', ...approvedVendorGuard, validate({ params: idParam }), f.cancelPayout);
export default r;
