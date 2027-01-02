import { asyncHandler } from "../../../utils/asyncHandler.js";
import mongoose from "mongoose";
import { ok, created, paginated } from "../../../utils/response.js";
import ApiError from "../../../utils/ApiError.js";
import {
  Wishlist,
  Hotel,
  Review,
  Booking,
  Notification,
  SupportTicket,
  Vendor,
} from "../../../models/index.js";
import {
  hotelCard,
  recomputeHotelRating,
} from "../../hotels/services/hotel.service.js";
import { getSettings } from "../../../services/settingsService.js";
import {
  notify,
  notifyAdmins,
  notifyVendorOwner,
} from "../../notifications/services/notification.service.js";
import { todayIST, addDays, parseDateOnly } from "../../../utils/dates.js";
import { randomCode } from "../../../utils/crypto.js";
import { audit } from "../../audit/services/audit.service.js";
import { sendToSupport } from "../../../services/emailService.js";
import { vendorOwnsHotel } from "../../../middlewares/auth.js";

// ------------------------------------------------------------ wishlist (per user, public hotels only)
export const wishlist = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const f = { userId: req.user._id };
  const [rows, total] = await Promise.all([
    Wishlist.find(f)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Wishlist.countDocuments(f),
  ]);
  const hotels = await Hotel.find({
    _id: { $in: rows.map((r) => r.hotelId) },
    ...Hotel.publicFilter(),
  })
    .populate("category", "name slug")
    .populate("amenities", "name")
    .lean();
  const map = new Map(hotels.map((h) => [String(h._id), h]));
  paginated(
    res,
    rows
      .map((r) => map.get(String(r.hotelId)))
      .filter(Boolean)
      .map((h) => hotelCard(h)),
    { page, limit, total },
  );
});
export const wishlistIds = asyncHandler(async (req, res) =>
  ok(
    res,
    (
      await Wishlist.find({ userId: req.user._id }).select("hotelId").lean()
    ).map((w) => w.hotelId),
  ),
);
export const addWishlist = asyncHandler(async (req, res) => {
  const { hotelId } = req.valid.params;
  if (!(await Hotel.exists({ _id: hotelId, ...Hotel.publicFilter() })))
    throw ApiError.notFound("Hotel not found", "HOTEL_NOT_FOUND");
  await Wishlist.updateOne(
    { userId: req.user._id, hotelId },
    { $setOnInsert: { userId: req.user._id, hotelId } },
    { upsert: true },
  );
  created(res, { wishlisted: true, hotelId });
});
export const removeWishlist = asyncHandler(async (req, res) => {
  await Wishlist.deleteOne({
    userId: req.user._id,
    hotelId: req.valid.params.hotelId,
  });
  ok(res, { wishlisted: false, hotelId: req.valid.params.hotelId });
});

// ------------------------------------------------------------ reviews
/** A review needs a COMPLETED stay of this customer, inside the review window, one review per booking. */
export const createReview = asyncHandler(async (req, res) => {
  const { bookingId, rating, title, comment, subRatings } = req.valid.body;
  const b = await Booking.findOne({ _id: bookingId, customerId: req.user._id });
  if (!b) throw ApiError.notFound("Booking not found", "BOOKING_NOT_FOUND");
  const settings = await getSettings();
  const stayedOver =
    b.bookingStatus === "completed" ||
    (b.bookingStatus === "confirmed" &&
      b.checkOut <= todayIST() &&
      b.checkedInAt);
  if (!stayedOver || b.noShow)
    throw ApiError.unprocessable(
      "You can review a stay only after it is completed",
      "REVIEW_NOT_ELIGIBLE",
    );
  if (todayIST() > addDays(b.checkOut, settings.reviewWindowDays))
    throw ApiError.unprocessable(
      `Reviews can be posted within ${settings.reviewWindowDays} days of check-out`,
      "REVIEW_WINDOW_CLOSED",
    );
  let review;
  try {
    review = await Review.create({
      hotelId: b.hotelId,
      vendorId: b.vendorId,
      customerId: req.user._id,
      bookingId: b._id,
      rating,
      title,
      comment,
      subRatings,
      verifiedStay: true,
      status: settings.reviewAutoApprove ? "approved" : "pending",
    });
  } catch (e) {
    if (e.code === 11000)
      throw ApiError.conflict(
        "You have already reviewed this stay",
        "REVIEW_EXISTS",
      );
    throw e;
  }
  if (review.status === "approved") await recomputeHotelRating(b.hotelId);
  else
    await notifyAdmins({
      type: "review_pending",
      title: "Review awaiting moderation",
      message: `${b.hotelSnapshot?.hotelName}: ${rating}★`,
      data: { reviewId: review._id },
    });
  created(res, { id: review._id, status: review.status });
});
export const myReviews = asyncHandler(async (req, res) =>
  ok(
    res,
    await Review.find({ customerId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(100)
      .select("-moderatedBy")
      .lean(),
  ),
);
export const reviewableBookings = asyncHandler(async (req, res) => {
  const reviewed = (
    await Review.find({ customerId: req.user._id, bookingId: { $ne: null } })
      .select("bookingId")
      .lean()
  ).map((r) => r.bookingId);
  const list = await Booking.find({
    customerId: req.user._id,
    bookingStatus: "completed",
    noShow: false,
    _id: { $nin: reviewed },
  })
    .sort({ checkOut: -1 })
    .limit(50)
    .select("bookingNumber hotelSnapshot.hotelName checkOut hotelId")
    .lean();
  ok(res, list);
});
export const vendorReviews = asyncHandler(async (req, res) => {
  const { page, limit, hotelId } = req.valid.query;
  if (hotelId && !vendorOwnsHotel(req, hotelId))
    throw ApiError.forbidden(
      "This staff account is not assigned to this property",
      "PROPERTY_ACCESS_DENIED",
    );
  const f = {
    vendorId: req.vendor._id,
    status: "approved",
    ...(hotelId
      ? { hotelId }
      : req.user.role === "vendor_staff"
        ? { hotelId: { $in: req.user.assignedHotels || [] } }
        : {}),
  };
  const [items, total] = await Promise.all([
    Review.find(f)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("hotelId", "hotelName")
      .populate("customerId", "name")
      .lean(),
    Review.countDocuments(f),
  ]);
  paginated(
    res,
    items.map((r) => ({
      id: r._id,
      hotel: r.hotelId?.hotelName,
      rating: r.rating,
      title: r.title,
      comment: r.comment,
      guest: r.customerId?.name?.split(" ")[0],
      vendorReply: r.vendorReply,
      createdAt: r.createdAt,
    })),
    { page, limit, total },
  );
});
export const replyReview = asyncHandler(async (req, res) => {
  const existing = await Review.findOne({
    _id: req.valid.params.id,
    vendorId: req.vendor._id,
    status: "approved",
  })
    .select("hotelId")
    .lean();
  if (!existing) throw ApiError.notFound("Review not found");
  if (!vendorOwnsHotel(req, existing.hotelId))
    throw ApiError.forbidden(
      "This staff account is not assigned to this property",
      "PROPERTY_ACCESS_DENIED",
    );
  const r = await Review.findOneAndUpdate(
    { _id: req.valid.params.id, vendorId: req.vendor._id, status: "approved" },
    {
      $set: {
        vendorReply: { text: req.valid.body.text, repliedAt: new Date() },
      },
    },
    { returnDocument: "after" },
  );
  if (!r) throw ApiError.notFound("Review not found");
  ok(res, { id: r._id, vendorReply: r.vendorReply });
});
export const moderateReview = (status) =>
  asyncHandler(async (req, res) => {
    const r = await Review.findOneAndUpdate(
      { _id: req.valid.params.id },
      {
        $set: {
          status,
          moderationNote: req.valid.body?.note,
          moderatedBy: req.user._id,
          moderatedAt: new Date(),
        },
      },
      { returnDocument: "after" },
    );
    if (!r) throw ApiError.notFound("Review not found");
    await recomputeHotelRating(r.hotelId);
    await audit(req, {
      action: `review.${status}`,
      entityType: "Review",
      entityId: r._id,
      summary: req.valid.body?.note,
    });
    ok(res, { id: r._id, status: r.status });
  });
export const adminReviews = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.valid.query;
  const f = { ...(status && { status }) };
  const [items, total] = await Promise.all([
    Review.find(f)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("hotelId", "hotelName")
      .populate("customerId", "name email")
      .lean(),
    Review.countDocuments(f),
  ]);
  paginated(res, items, { page, limit, total });
});

// ------------------------------------------------------------ notifications (own only)
export const notifications = asyncHandler(async (req, res) => {
  const { page, limit, unread, hotelId, from, to } = req.valid.query;
  if (["vendor", "vendor_staff"].includes(req.user.role) && hotelId) {
    if (
      !(await Hotel.exists({
        _id: hotelId,
        vendorId: req.vendor._id,
        deletedAt: null,
      }))
    ) {
      throw ApiError.notFound("Hotel not found", "HOTEL_NOT_FOUND");
    }
  }
  const f = {
    userId: req.user._id,
    ...(unread && { readAt: null }),
    ...(hotelId && {
      "data.hotelId": { $in: [hotelId, new mongoose.Types.ObjectId(hotelId)] },
    }),
    ...(from || to
      ? {
          createdAt: {
            ...(from && { $gte: parseDateOnly(from) }),
            ...(to && { $lt: addDays(parseDateOnly(to), 1) }),
          },
        }
      : {}),
  };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(f)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Notification.countDocuments(f),
    Notification.countDocuments({ userId: req.user._id, readAt: null }),
  ]);
  res.json({
    success: true,
    data: items,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      unread: unreadCount,
    },
  });
});
export const unreadCount = asyncHandler(async (req, res) =>
  ok(res, {
    unread: await Notification.countDocuments({
      userId: req.user._id,
      readAt: null,
    }),
  }),
);
export const markRead = asyncHandler(async (req, res) => {
  const r = await Notification.updateOne(
    { _id: req.valid.params.id, userId: req.user._id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  if (
    !r.matchedCount &&
    !(await Notification.exists({
      _id: req.valid.params.id,
      userId: req.user._id,
    }))
  )
    throw ApiError.notFound("Notification not found");
  ok(res, { read: true });
});
export const markAllRead = asyncHandler(async (req, res) =>
  ok(res, {
    updated: (
      await Notification.updateMany(
        { userId: req.user._id, readAt: null },
        { $set: { readAt: new Date() } },
      )
    ).modifiedCount,
  }),
);

// ------------------------------------------------------------ support tickets (customer + vendor)
async function ownedTicket(req, id) {
  const t = await SupportTicket.findOne({ _id: id, userId: req.user._id });
  if (!t) throw ApiError.notFound("Ticket not found", "TICKET_NOT_FOUND");
  return t;
}
export const createTicket = asyncHandler(async (req, res) => {
  const b = req.valid.body;
  if (b.hotelId) {
    const hotel = await Hotel.findById(b.hotelId).select('_id vendorId deletedAt');
    if (!hotel || hotel.deletedAt) throw ApiError.notFound('Property not found', 'HOTEL_NOT_FOUND');
    if (['vendor', 'vendor_staff'].includes(req.user.role)) {
      const ownsProperty = req.user.role === 'vendor'
        ? String((await Vendor.findOne({ userId: req.user._id }).select('_id'))?._id) === String(hotel.vendorId)
        : vendorOwnsHotel(req, hotel._id);
      if (!ownsProperty) {
        throw ApiError.forbidden('You cannot attach a support request to this property', 'PROPERTY_ACCESS_DENIED');
      }
    }
    if (req.user.role === 'customer' && !(await Hotel.exists({ _id: hotel._id, ...Hotel.publicFilter() }))) {
      throw ApiError.notFound('Property not found', 'HOTEL_NOT_FOUND');
    }
  }
  if (b.bookingId) {
    const filter = ["vendor", "vendor_staff"].includes(req.user.role)
      ? { _id: b.bookingId, vendorId: req.vendor._id }
      : { _id: b.bookingId, customerId: req.user._id };
    if (!(await Booking.exists(filter)))
      throw ApiError.notFound("Booking not found", "BOOKING_NOT_FOUND"); // cannot attach someone else's booking
  }
  const t = await SupportTicket.create({
    ticketNumber: `TKT-${randomCode(6)}`,
    userId: req.user._id,
    userRole: req.user.role,
    bookingId: b.bookingId,
    hotelId: b.hotelId,
    subject: b.subject,
    category: b.category,
    priority: b.priority || "normal",
    messages: [
      { senderId: req.user._id, senderRole: req.user.role, message: b.message },
    ],
  });
  await notifyAdmins({
    type: "support_ticket",
    title: `New ticket ${t.ticketNumber}`,
    message: b.subject,
    data: { ticketId: t._id },
  });
  void sendToSupport({
    subject: `New ticket ${t.ticketNumber}: ${b.subject}`,
    replyTo: req.user.email,
    fields: {
      Ticket: t.ticketNumber,
      From: req.user.name,
      Email: req.user.email,
      Role: req.user.role,
      Category: b.category,
      Message: b.message,
    },
  });
  created(res, t);
});

export const createNoShowDispute = asyncHandler(async (req, res) => {
  const { bookingId, message } = req.valid.body;
  const booking = await Booking.findOne({ _id: bookingId, customerId: req.user._id });
  if (!booking) throw ApiError.notFound("Booking not found", "BOOKING_NOT_FOUND");
  if (!booking.noShow) throw ApiError.conflict("Only bookings recorded as no-shows can be disputed", "BOOKING_NOT_MARKED_NO_SHOW");
  const subject = `No-show dispute for ${booking.bookingNumber}`;
  const ticket = await SupportTicket.create({
    ticketNumber: `TKT-${randomCode(6)}`,
    userId: req.user._id,
    userRole: req.user.role,
    bookingId: booking._id,
    subject,
    category: "booking",
    priority: "high",
    messages: [{ senderId: req.user._id, senderRole: req.user.role, message }],
  });
  await notifyAdmins({
    type: "support_ticket",
    title: `No-show dispute ${ticket.ticketNumber}`,
    message: subject,
    data: { ticketId: ticket._id, bookingId: booking._id },
  });
  void sendToSupport({
    subject: `New ticket ${ticket.ticketNumber}: ${subject}`,
    replyTo: req.user.email,
    fields: {
      Ticket: ticket.ticketNumber,
      From: req.user.name,
      Email: req.user.email,
      Role: req.user.role,
      Category: "booking",
      Message: message,
    },
  });
  created(res, ticket);
});
export const myTickets = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.valid.query;
  const f = { userId: req.user._id, ...(status && { status }) };
  const [items, total] = await Promise.all([
    SupportTicket.find(f)
      .sort({ updatedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .select("-messages")
      .populate('hotelId', 'hotelName')
      .lean(),
    SupportTicket.countDocuments(f),
  ]);
  paginated(res, items, { page, limit, total });
});
export const getTicket = asyncHandler(async (req, res) => {
  const ticket = await ownedTicket(req, req.valid.params.id);
  await ticket.populate('hotelId', 'hotelName');
  ok(res, ticket);
});
export const replyTicket = asyncHandler(async (req, res) => {
  const t = await ownedTicket(req, req.valid.params.id);
  if (t.status === "closed")
    throw ApiError.conflict("This ticket is closed", "TICKET_CLOSED");
  t.messages.push({
    senderId: req.user._id,
    senderRole: req.user.role,
    message: req.valid.body.message,
  });
  if (t.status === "resolved") t.status = "open";
  await t.save();
  await notifyAdmins({
    type: "support_reply",
    title: `Reply on ${t.ticketNumber}`,
    message: req.valid.body.message.slice(0, 100),
    data: { ticketId: t._id },
  });
  void sendToSupport({
    subject: `Reply on ticket ${t.ticketNumber}`,
    replyTo: req.user.email,
    fields: {
      Ticket: t.ticketNumber,
      From: req.user.name,
      Email: req.user.email,
      Message: req.valid.body.message,
    },
  });
  ok(res, t);
});
export const closeTicket = asyncHandler(async (req, res) => {
  const t = await ownedTicket(req, req.valid.params.id);
  t.status = "closed";
  await t.save();
  ok(res, { id: t._id, status: t.status });
});
export { notify, notifyVendorOwner };
