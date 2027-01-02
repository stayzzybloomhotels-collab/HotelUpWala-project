import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../../middlewares/validate.js';
import { vendorGuard, approvedVendorGuard, requireVendorPermission } from '../../../middlewares/auth.js';
import { uploadImages, requireFiles } from '../../../middlewares/upload.js';
import * as c from '../controllers/vendorHotel.controller.js';
import * as inv from '../../inventory/controllers/vendorInventory.controller.js';
import * as iv from '../../inventory/validators/inventory.validator.js';
import * as v from '../validators/hotel.validator.js';
import { idParam } from '../../../validators/common.js';

const r = Router();
// Reading is allowed for any vendor account; every mutation needs an APPROVED vendor.
r.get('/hotels', ...vendorGuard, requireVendorPermission('properties.view'), validate({ query: v.hotelListQuery }), c.listHotels);
r.get('/hotels/:id', ...vendorGuard, requireVendorPermission('properties.view'), validate({ params: idParam }), c.getHotel);
r.post('/hotels', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ body: v.createHotel }), c.createHotel);
r.patch('/hotels/:id', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam, body: v.updateHotel }), c.updateHotel);
r.patch('/hotels/:id/facilities-rules', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam, body: v.hotelFacilitiesRulesUpdate }), c.updateFacilitiesRules);
r.post('/hotels/:id/change-requests', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam, body: v.hotelChangeRequest }), c.requestHotelChange);
r.post('/hotels/:id/change-requests/images', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam }), ...uploadImages('images', 10), requireFiles, c.requestHotelImageChange);
r.delete('/hotels/:id/change-requests/:requestId', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: v.hotelChangeRequestParams }), c.withdrawChangeRequest);
r.patch('/hotels/:id/privacy-policy', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam }), c.resubmitPrivacyPolicy);
r.patch('/hotels/:id/active', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam, body: z.object({ active: z.boolean() }) }), c.setActive);
r.delete('/hotels/:id', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam }), c.deleteHotel);
r.post('/hotels/:id/images', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam }), ...uploadImages('images', 10), requireFiles, c.uploadImages);
r.patch('/hotels/:id/images', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam, body: v.imageOrder }), c.arrangeImages);
r.delete('/hotels/:id/images/:imageId', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: v.idAndImage }), c.deleteImage);
r.post('/hotels/:id/submit', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam }), c.submitForApproval);

r.get('/hotels/:hotelId/rooms', ...vendorGuard, requireVendorPermission('properties.view'), validate({ params: v.hotelIdParam }), c.listRooms);
r.post('/hotels/:hotelId/rooms', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: v.hotelIdParam, body: v.createRoom }), c.createRoom);
r.get('/rooms/:id', ...vendorGuard, requireVendorPermission('properties.view'), validate({ params: idParam }), c.getRoom);
r.patch('/rooms/:id', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam, body: v.updateRoom }), c.updateRoom);
r.delete('/rooms/:id', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam }), c.deleteRoom);
r.post('/rooms/:id/images', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: idParam }), ...uploadImages('images', 10), requireFiles, c.uploadRoomImages);
r.delete('/rooms/:id/images/:imageId', ...approvedVendorGuard, requireVendorPermission('properties.manage'), validate({ params: v.idAndImage }), c.deleteRoomImage);

// ---- date-wise inventory & pricing (the vendor id comes from the token; the room must belong to that vendor) ----
r.get('/rooms/:id/calendar', ...vendorGuard, requireVendorPermission('inventory.manage'), validate({ params: idParam, query: iv.calendarQuery }), inv.calendar);
r.put('/rooms/:id/inventory', ...approvedVendorGuard, requireVendorPermission('inventory.manage'), validate({ params: idParam, body: iv.bulkUpdate }), inv.bulkUpdate);
r.post('/rooms/:id/inventory/block', ...approvedVendorGuard, requireVendorPermission('inventory.manage'), validate({ params: idParam, body: iv.blockBody }), inv.block);
r.post('/rooms/:id/inventory/unblock', ...approvedVendorGuard, requireVendorPermission('inventory.manage'), validate({ params: idParam, body: iv.unblockBody }), inv.unblock);
r.get('/hotels/:hotelId/inventory/summary', ...vendorGuard, requireVendorPermission('inventory.manage'), validate({ params: v.hotelIdParam, query: iv.summaryQuery }), inv.hotelSummary);
export default r;
