export const ROLES = Object.freeze({
  CUSTOMER: "customer",
  VENDOR: "vendor",
  VENDOR_STAFF: "vendor_staff",
  ADMIN: "admin",
});

export const VENDOR_STAFF_PERMISSIONS = Object.freeze([
  "properties.view",
  "properties.manage",
  "bookings.view",
  "bookings.manage",
  "inventory.manage",
  "finance.view",
  "reviews.manage",
  "marketing.manage",
  "support.manage",
]);

export const USER_STATUS = Object.freeze({
  ACTIVE: "active",
  BLOCKED: "blocked",
  SUSPENDED: "suspended",
});

export const VENDOR_STATUS = Object.freeze({
  PENDING: "pending",
  UNDER_REVIEW: "under_review",
  APPROVED: "approved",
  REJECTED: "rejected",
  SUSPENDED: "suspended",
});
export const KYC_STATUS = Object.freeze({
  NOT_SUBMITTED: "not_submitted",
  SUBMITTED: "submitted",
  VERIFIED: "verified",
  REJECTED: "rejected",
});
export const KYC_DOC_TYPES = [
  "pan_card",
  "gst_certificate",
  "business_registration",
  "address_proof",
  "cancelled_cheque",
  "owner_id_proof",
  "property_license",
  "other",
];

export const HOTEL_STATUS = Object.freeze({
  DRAFT: "draft",
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
  SUSPENDED: "suspended",
});
export const PROPERTY_TYPES = [
  "Hotel",
  "Resort",
  "Boutique Hotel",
  "Budget Inn",
  "Homestay",
  "Villa",
  "Hostel",
  "Guest House",
];
export const MEAL_PLANS = [
  "room_only",
  "breakfast",
  "half_board",
  "full_board",
  "all_inclusive",
];

export const INVENTORY_STATUS = Object.freeze({
  OPEN: "open",
  CLOSED: "closed",
});

export const BOOKING_STATUS = Object.freeze({
  PENDING: "pending",
  PAYMENT_PENDING: "payment_pending",
  CONFIRMED: "confirmed",
  CANCELLED: "cancelled",
  COMPLETED: "completed",
  FAILED: "failed",
  REFUND_PENDING: "refund_pending",
  REFUNDED: "refunded",
  EXPIRED: "expired",
});
export const PAYMENT_STATUS = Object.freeze({
  UNPAID: "unpaid",
  PENDING: "pending",
  PAID: "paid",
  FAILED: "failed",
  REFUNDED: "refunded",
  PARTIALLY_REFUNDED: "partially_refunded",
});
export const PAYMENT_TXN_STATUS = Object.freeze({
  CREATED: "created",
  AUTHORIZED: "authorized",
  CAPTURED: "captured",
  FAILED: "failed",
  REFUNDED: "refunded",
});
export const REFUND_STATUS_BOOKING = Object.freeze({
  NONE: "none",
  PENDING: "pending",
  PROCESSING: "processing",
  PROCESSED: "processed",
  FAILED: "failed",
});
export const REFUND_STATUS = Object.freeze({
  PENDING: "pending",
  PROCESSING: "processing",
  PROCESSED: "processed",
  FAILED: "failed",
});

export const PAYOUT_STATUS = Object.freeze({
  REQUESTED: "requested",
  APPROVED: "approved",
  REJECTED: "rejected",
  PAID: "paid",
  FAILED: "failed",
  CANCELLED: "cancelled",
});
export const LEDGER_TYPE = Object.freeze({
  BOOKING_CREDIT: "booking_credit",
  BOOKING_RELEASE: "booking_release",
  REFUND_REVERSAL: "refund_reversal",
  PAYOUT_HOLD: "payout_hold",
  PAYOUT_RELEASE: "payout_release",
  PAYOUT_PAID: "payout_paid",
  ADJUSTMENT: "adjustment",
});

export const TICKET_STATUS = Object.freeze({
  OPEN: "open",
  IN_PROGRESS: "in_progress",
  RESOLVED: "resolved",
  CLOSED: "closed",
});
export const REVIEW_STATUS = Object.freeze({
  PENDING: "pending",
  APPROVED: "approved",
  REJECTED: "rejected",
});
export const OTP_PURPOSE = Object.freeze({
  REGISTER: "register",
  VERIFY_CONTACT: "verify_contact",
  LOGIN: "login",
  PASSWORD_RESET: "password_reset",
});

export const PERMISSIONS = Object.freeze([
  "dashboard.view",
  "vendors.view",
  "vendors.manage",
  "vendors.view_kyc",
  "vendors.view_bank",
  "hotels.view",
  "hotels.manage",
  "customers.view",
  "customers.manage",
  "bookings.view",
  "bookings.manage",
  "payments.view",
  "refunds.manage",
  "finance.commission",
  "payouts.manage",
  "content.manage",
  "coupons.manage",
  "support.manage",
  "notifications.manage",
  "settings.manage",
  "audit.view",
  "reports.view",
  "admins.manage",
]);

/**
 * Booking state machine. Every status change MUST go through assertTransition().
 * See docs/BOOKING_FLOW.md for the narrative description.
 */
export const BOOKING_TRANSITIONS = Object.freeze({
  [BOOKING_STATUS.PENDING]: [
    BOOKING_STATUS.CONFIRMED,
    BOOKING_STATUS.CANCELLED,
  ], // paid, awaiting vendor acceptance
  [BOOKING_STATUS.PAYMENT_PENDING]: [
    BOOKING_STATUS.CONFIRMED,
    BOOKING_STATUS.PENDING,
    BOOKING_STATUS.FAILED,
    BOOKING_STATUS.EXPIRED,
  ],
  [BOOKING_STATUS.CONFIRMED]: [
    BOOKING_STATUS.CANCELLED,
    BOOKING_STATUS.COMPLETED,
  ],
  [BOOKING_STATUS.CANCELLED]: [BOOKING_STATUS.REFUND_PENDING],
  [BOOKING_STATUS.REFUND_PENDING]: [BOOKING_STATUS.REFUNDED],
  [BOOKING_STATUS.EXPIRED]: [
    BOOKING_STATUS.CONFIRMED,
    BOOKING_STATUS.PENDING,
    BOOKING_STATUS.REFUND_PENDING,
  ], // late payment capture: re-hold or auto-refund
  [BOOKING_STATUS.FAILED]: [],
  [BOOKING_STATUS.COMPLETED]: [],
  [BOOKING_STATUS.REFUNDED]: [],
});

/** Cancellation presets. A rule reads: "cancelled at least N hours before check-in => refund P% of the refundable amount". */
export const CANCELLATION_PRESETS = Object.freeze({
  free: [
    { hoursBeforeCheckIn: 24, refundPercent: 100 },
    { hoursBeforeCheckIn: 0, refundPercent: 0 },
  ],
  moderate: [
    { hoursBeforeCheckIn: 72, refundPercent: 100 },
    { hoursBeforeCheckIn: 24, refundPercent: 50 },
    { hoursBeforeCheckIn: 0, refundPercent: 0 },
  ],
  strict: [
    { hoursBeforeCheckIn: 168, refundPercent: 100 },
    { hoursBeforeCheckIn: 72, refundPercent: 50 },
    { hoursBeforeCheckIn: 0, refundPercent: 0 },
  ],
  non_refundable: [{ hoursBeforeCheckIn: 0, refundPercent: 0 }],
});
