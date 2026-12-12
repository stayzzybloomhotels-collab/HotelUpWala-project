import mongoose from 'mongoose';

const couponSchema = new mongoose.Schema({
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
  code: { type: String, required: true, uppercase: true, trim: true, unique: true, match: /^[A-Z0-9_-]{3,24}$/ },
  title: String,
  description: String,
  discountType: { type: String, enum: ['percentage', 'flat'], required: true },
  value: { type: Number, required: true, min: 0 },
  maxDiscount: { type: Number, min: 0 },       // cap for percentage coupons
  minBookingAmount: { type: Number, default: 0, min: 0 },
  validFrom: Date,
  validTill: Date,
  usageLimit: { type: Number, min: 1 },        // total redemptions across all users
  perUserLimit: { type: Number, default: 1, min: 1 },
  usedCount: { type: Number, default: 0 },
  firstBookingOnly: { type: Boolean, default: false },
  weekendOnly: { type: Boolean, default: false }, // stay must include a Friday or Saturday night (the static "WEEKEND20" idea)
  applicableHotels: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Hotel' }],
  applicableCities: [String],
  fundedBy: { type: String, enum: ['platform', 'vendor'], default: 'platform' }, // who bears the discount in settlement
  isPublic: { type: Boolean, default: true },  // listed on the offers page
  active: { type: Boolean, default: true },
  seed: { type: Boolean, default: false },
}, { timestamps: true });
couponSchema.index({ active: 1, isPublic: 1, validTill: 1 });
couponSchema.index({ vendorId: 1, active: 1, createdAt: -1 });

const redemptionSchema = new mongoose.Schema({
  couponId: { type: mongoose.Schema.Types.ObjectId, ref: 'Coupon', required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  bookingId: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, unique: true },
  discountAmount: Number,
  status: { type: String, enum: ['reserved', 'applied', 'released'], default: 'reserved' },
}, { timestamps: true });
redemptionSchema.index({ couponId: 1, userId: 1 });

// Atomic per-user counter: findOneAndUpdate({couponId,userId,count:{$lt:limit}}, {$inc}, {upsert}) - a duplicate-key error
// on the upsert means the user is already at the limit, which makes the limit race-proof without transactions.
const userCounterSchema = new mongoose.Schema({
  couponId: { type: mongoose.Schema.Types.ObjectId, required: true },
  userId: { type: mongoose.Schema.Types.ObjectId, required: true },
  count: { type: Number, default: 0 },
});
userCounterSchema.index({ couponId: 1, userId: 1 }, { unique: true });

export const Coupon = mongoose.model('Coupon', couponSchema);
export const CouponRedemption = mongoose.model('CouponRedemption', redemptionSchema);
export const CouponUserCounter = mongoose.model('CouponUserCounter', userCounterSchema);
export default Coupon;
