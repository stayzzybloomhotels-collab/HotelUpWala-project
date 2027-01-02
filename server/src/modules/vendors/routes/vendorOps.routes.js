import { Router } from 'express';
import { validate } from '../../../middlewares/validate.js';
import { vendorGuard, approvedVendorGuard, requireVendorOwner, requireVendorPermission } from '../../../middlewares/auth.js';
import * as b from '../../bookings/controllers/vendorBooking.controller.js';
import * as f from '../../payouts/controllers/vendorFinance.controller.js';
import * as v from '../../bookings/validators/booking.validator.js';
import * as pv from '../validators/profile.validator.js';
import * as promotions from '../controllers/vendorPromotion.controller.js';
import * as ota from '../controllers/vendorOTA.controller.js';
import * as otaV from '../../admin/validators/ota.validator.js';
import { idParam, pageQuery, boolish, searchText, objectId } from '../../../validators/common.js';

const r = Router();
r.get('/dashboard', ...vendorGuard, requireVendorPermission('bookings.view'), validate({ query: v.vendorDashboardQuery }), b.dashboard);
r.get('/analytics', ...vendorGuard, requireVendorPermission('bookings.view'), validate({ query: v.vendorAnalyticsQuery }), b.analytics);
r.get('/bookings', ...vendorGuard, requireVendorPermission('bookings.view'), validate({ query: v.vendorBookingList }), b.list);
r.get('/bookings/:id', ...vendorGuard, requireVendorPermission('bookings.view'), validate({ params: idParam }), b.detail);
r.get('/bookings/:id/invoice', ...vendorGuard, requireVendorPermission('bookings.view'), validate({ params: idParam }), b.invoice);
r.post('/bookings/:id/accept', ...approvedVendorGuard, requireVendorPermission('bookings.manage'), validate({ params: idParam }), b.decide(true));
r.post('/bookings/:id/reject', ...approvedVendorGuard, requireVendorPermission('bookings.manage'), validate({ params: idParam, body: v.vendorReason }), b.decide(false));
r.post('/bookings/:id/check-in', ...approvedVendorGuard, requireVendorPermission('bookings.manage'), validate({ params: idParam }), b.checkIn);
r.post('/bookings/:id/check-out', ...approvedVendorGuard, requireVendorPermission('bookings.manage'), validate({ params: idParam }), b.checkOut);
r.post('/bookings/:id/no-show', ...approvedVendorGuard, requireVendorPermission('bookings.manage'), validate({ params: idParam }), b.noShow);
r.post('/bookings/:id/cancel', ...approvedVendorGuard, requireVendorPermission('bookings.manage'), validate({ params: idParam, body: v.vendorReason }), b.cancel);

r.get('/promotions', ...vendorGuard, requireVendorPermission('marketing.manage'), validate({ query: pageQuery.extend({ active: boolish.optional(), q: searchText.optional() }).strict() }), promotions.list);
r.post('/promotions', ...approvedVendorGuard, requireVendorPermission('marketing.manage'), validate({ body: pv.createPromotion }), promotions.create);
r.patch('/promotions/:id', ...approvedVendorGuard, requireVendorPermission('marketing.manage'), validate({ params: idParam, body: pv.updatePromotion }), promotions.update);
r.delete('/promotions/:id', ...approvedVendorGuard, requireVendorPermission('marketing.manage'), validate({ params: idParam }), promotions.remove);

r.get('/finance/summary', ...vendorGuard, requireVendorPermission('finance.view'), validate({ query: v.financeSummaryQuery }), f.summary);
r.get('/finance/transactions', ...vendorGuard, requireVendorPermission('finance.view'), validate({ query: v.ledgerQuery.extend({ hotelId: objectId.optional() }) }), f.transactions);
r.get('/finance/statement', ...vendorGuard, requireVendorPermission('finance.view'), validate({ query: v.rangeQuery.extend({ hotelId: objectId.optional() }) }), f.statement);
r.get('/finance/payouts', ...vendorGuard, requireVendorPermission('finance.view'), validate({ query: pageQuery }), f.listPayouts);
r.post('/finance/payouts', ...approvedVendorGuard, requireVendorOwner, requireVendorPermission('finance.view'), validate({ body: v.payoutRequestBody }), f.requestPayout);
r.post('/finance/payouts/:id/cancel', ...approvedVendorGuard, requireVendorOwner, requireVendorPermission('finance.view'), validate({ params: idParam }), f.cancelPayout);

r.get('/ota/connections', ...vendorGuard, requireVendorPermission('properties.view'), validate({ query: pageQuery }), ota.listConnections);
r.post('/ota/connections', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ body: otaV.connectionRequest }), ota.requestConnection);
export default r;
