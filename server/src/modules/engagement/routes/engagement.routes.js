import { Router } from 'express';
import { validate } from '../../../middlewares/validate.js';
import { authenticate, authorize, vendorGuard, requireVendorPermission } from '../../../middlewares/auth.js';
import * as c from '../controllers/engagement.controller.js';
import * as v from '../validators/engagement.validator.js';
import { idParam } from '../../../validators/common.js';

const r = Router();
// customer
r.get('/customer/wishlist', authenticate, authorize('customer'), validate({ query: v.pageOnly }), c.wishlist);
r.get('/customer/wishlist/ids', authenticate, authorize('customer'), c.wishlistIds);
r.post('/customer/wishlist/:hotelId', authenticate, authorize('customer'), validate({ params: v.wishlistParam }), c.addWishlist);
r.delete('/customer/wishlist/:hotelId', authenticate, authorize('customer'), validate({ params: v.wishlistParam }), c.removeWishlist);
r.post('/customer/reviews', authenticate, authorize('customer'), validate({ body: v.reviewBody }), c.createReview);
r.get('/customer/reviews', authenticate, authorize('customer'), c.myReviews);
r.get('/customer/reviews/eligible-bookings', authenticate, authorize('customer'), c.reviewableBookings);
// vendor
r.get('/vendor/reviews', ...vendorGuard, requireVendorPermission('reviews.manage'), validate({ query: v.vendorReviewQuery }), c.vendorReviews);
r.post('/vendor/reviews/:id/reply', ...vendorGuard, requireVendorPermission('reviews.manage'), validate({ params: idParam, body: v.replyBody }), c.replyReview);
// every role: own notifications
r.get('/notifications', authenticate, validate({ query: v.notificationQuery }), c.notifications);
r.get('/notifications/unread-count', authenticate, c.unreadCount);
r.post('/notifications/read-all', authenticate, c.markAllRead);
r.post('/notifications/:id/read', authenticate, validate({ params: idParam }), c.markRead);
// support (customer + vendor)
r.use('/support', authenticate, authorize('customer', 'vendor', 'vendor_staff'));
r.post('/support/tickets', validate({ body: v.ticketBody }), c.createTicket);
r.post('/support/tickets/no-show-dispute', authorize('customer'), validate({ body: v.noShowDisputeBody }), c.createNoShowDispute);
r.get('/support/tickets', validate({ query: v.ticketQuery }), c.myTickets);
r.get('/support/tickets/:id', validate({ params: idParam }), c.getTicket);
r.post('/support/tickets/:id/messages', validate({ params: idParam, body: v.messageBody }), c.replyTicket);
r.post('/support/tickets/:id/close', validate({ params: idParam }), c.closeTicket);
export default r;
