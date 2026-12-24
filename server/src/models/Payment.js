import mongoose from "mongoose";
import { PAYMENT_TXN_STATUS } from "../constants/index.js";

const schema = new mongoose.Schema(
  {
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      index: true,
    },
    customerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    gateway: { type: String, enum: ["razorpay", "mock"], required: true },
    gatewayOrderId: { type: String, required: true, unique: true },
    gatewayPaymentId: { type: String },
    amount: { type: Number, required: true }, // rupees
    amountPaise: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    status: {
      type: String,
      enum: Object.values(PAYMENT_TXN_STATUS),
      default: PAYMENT_TXN_STATUS.CREATED,
    },
    signatureVerified: { type: Boolean, default: false },
    webhookEventId: { type: String },
    idempotencyKey: { type: String },
    paymentMethod: String,
    failureReason: String,
    capturedAt: Date,
    reconciliationAttempts: { type: Number, default: 0 },
    lastReconciliationAt: Date,
    nextReconciliationAt: Date,
    reconciliationBlocked: { type: Boolean, default: false },
    reconciliationError: String,
    reconciliationLockUntil: Date,
    refundedAmount: { type: Number, default: 0 },
    raw: { type: mongoose.Schema.Types.Mixed, select: false }, // last gateway payload for reconciliation
  },
  { timestamps: true },
);
schema.index(
  { gatewayPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { gatewayPaymentId: { $type: "string" } },
  },
);
schema.index(
  { webhookEventId: 1 },
  {
    unique: true,
    partialFilterExpression: { webhookEventId: { $type: "string" } },
  },
);
schema.index(
  { idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: "string" } },
  },
);
schema.index({ status: 1, createdAt: -1 });
schema.set("toJSON", {
  transform: (_d, r) => {
    delete r.__v;
    delete r.raw;
    delete r.reconciliationAttempts;
    delete r.lastReconciliationAt;
    delete r.nextReconciliationAt;
    delete r.reconciliationBlocked;
    delete r.reconciliationError;
    delete r.reconciliationLockUntil;
    return r;
  },
});
export default mongoose.model("Payment", schema);
