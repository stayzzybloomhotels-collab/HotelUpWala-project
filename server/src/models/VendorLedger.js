import mongoose from "mongoose";
import { LEDGER_TYPE } from "../constants/index.js";

const schema = new mongoose.Schema(
  {
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
    },
    type: { type: String, enum: Object.values(LEDGER_TYPE), required: true },
    entryKey: { type: String, required: true },
    pendingDelta: { type: Number, default: 0 },
    availableDelta: { type: Number, default: 0 },
    paidDelta: { type: Number, default: 0 },
    grossAmount: { type: Number, default: 0 },
    commissionAmount: { type: Number, default: 0 },
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking" },
    payoutId: { type: mongoose.Schema.Types.ObjectId, ref: "Payout" },
    refundId: { type: mongoose.Schema.Types.ObjectId, ref: "Refund" },
    description: String,
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
schema.index({ vendorId: 1, entryKey: 1 }, { unique: true });
schema.index({ vendorId: 1, createdAt: -1 });
schema.index({ vendorId: 1, type: 1, createdAt: -1 });
schema.index({ bookingId: 1 });

const blocked = [
  "updateOne",
  "updateMany",
  "findOneAndUpdate",
  "findOneAndReplace",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "findOneAndDelete",
];
blocked.forEach((op) =>
  schema.pre(op, function immutable() {
    throw new Error("VendorLedger entries are immutable");
  }),
);
schema.pre("save", async function immutableSave() {
  if (!this.isNew) throw new Error("VendorLedger entries are immutable");
});
export default mongoose.model("VendorLedger", schema);
