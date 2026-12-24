import mongoose from 'mongoose';
import { BOOKING_STATUS, PAYMENT_STATUS, REFUND_STATUS_BOOKING } from '../constants/index.js';

const guestSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 100 },
  type: { type: String, enum: ['adult', 'child'], default: 'adult' },
  age: { type: Number, min: 0, max: 120 },
}, { _id: false });
const historySchema = new mongoose.Schema({
  from: String, to: String, at: { type: Date, default: Date.now },
  byUserId: mongoose.Schema.Types.ObjectId, byRole: String, reason: String,
}, { _id: false });

const bookingSchema = new mongoose.Schema({
  bookingNumber: { type: String, required: true, unique: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
  hotelId: { type: mongoose.Schema.Types.ObjectId, ref: 'Hotel', required: true },
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: 'Room', required: true },
  checkIn: { type: Date, required: true },   // 00:00 UTC of the first night
  checkOut: { type: Date, required: true },  // 00:00 UTC of the departure day (not a stay night)
  nights: { type: Number, required: true, min: 1 },
  roomQuantity: { type: Number, required: true, min: 1, max: 2 },
  adults: { type: Number, required: true, min: 1 },
  children: { type: Number, default: 0, min: 0 },
  roomGuests: { type: [{ _id: false, adults: { type: Number, required: true, min: 1, max: 3 }, children: { type: Number, required: true, min: 0, max: 2 } }], default: undefined, validate: [(rooms) => rooms.length >= 1 && rooms.length <= 2 && rooms.every((room) => room.adults + room.children <= 3), 'Invalid room-wise guest distribution'] },
  guestDetails: {
    primary: { name: { type: String, required: true }, email: { type: String, required: true }, mobile: { type: String, required: true } },
    guests: [guestSchema],
    specialRequests: { type: String, maxlength: 500 },
    arrivalTime: String,
  },
  // ---- immutable snapshots: later hotel/room/policy/price changes never alter an existing booking ----
  hotelSnapshot: { hotelName: String, slug: String, address: mongoose.Schema.Types.Mixed, city: String, state: String, checkInTime: String, checkOutTime: String, vendorBusinessName: String, vendorGSTIN: String, image: String },
  priceSnapshot: {
    roomName: String, mealPlan: String, bedType: String, currency: { type: String, default: 'INR' },
    nightly: [{ _id: false, date: Date, price: Number, extraGuestCharge: Number }], // per room per night
    roomCharges: Number, extraGuestCharges: Number, extraGuests: Number,
  },
  taxSnapshot: { ruleDescription: String, perNight: [{ _id: false, date: Date, taxableAmount: Number, ratePercent: Number, amount: Number }], totalTax: Number, platformFeeTax: Number, configVersion: Number },
  couponSnapshot: { couponId: mongoose.Schema.Types.ObjectId, code: String, discountType: String, value: Number, maxDiscount: Number, fundedBy: String, discountAmount: Number },
  commissionSnapshot: { percent: Number, source: String, base: Number, amount: Number, vendorNet: Number },
  cancellationPolicySnapshot: { type: { type: String }, rules: [{ _id: false, hoursBeforeCheckIn: Number, refundPercent: Number }], description: String, checkInTime: String },
  subtotal: { type: Number, required: true }, discount: { type: Number, default: 0 }, taxes: { type: Number, default: 0 },
  platformFee: { type: Number, default: 0 }, totalAmount: { type: Number, required: true },
  paymentStatus: { type: String, enum: Object.values(PAYMENT_STATUS), default: PAYMENT_STATUS.UNPAID },
  bookingStatus: { type: String, enum: Object.values(BOOKING_STATUS), default: BOOKING_STATUS.PAYMENT_PENDING },
  statusHistory: { type: [historySchema], default: [] },
  // ---- inventory hold bookkeeping ----
  inventoryState: { type: String, enum: ['held', 'booked', 'released'], default: 'held' },
  holdExpiresAt: Date,
  idempotencyKey: { type: String, maxlength: 100 },
  vendorApproval: { required: { type: Boolean, default: false }, decidedAt: Date, decidedBy: mongoose.Schema.Types.ObjectId, reason: String },
  // ---- lifecycle ----
  confirmedAt: Date, completedAt: Date, checkedInAt: Date, checkedOutAt: Date, noShow: { type: Boolean, default: false },
  cancellationReason: String,
  cancellationRequest: { status: { type: String, enum: ['none', 'requested', 'approved', 'rejected'], default: 'none' }, reason: String, requestedAt: Date, decidedBy: mongoose.Schema.Types.ObjectId, decidedAt: Date, refundPercent: Number, note: String },
  cancellationDetails: { cancelledBy: mongoose.Schema.Types.ObjectId, cancelledByRole: String, cancelledAt: Date, hoursBeforeCheckIn: Number, refundPercent: Number, refundAmount: Number, penaltyAmount: Number },
  refundStatus: { type: String, enum: Object.values(REFUND_STATUS_BOOKING), default: REFUND_STATUS_BOOKING.NONE },
  invoice: { number: String, issuedAt: Date },
  settlementReleasedAt: Date, // vendor funds moved pending -> available
  seed: { type: Boolean, default: false },
}, { timestamps: true });

bookingSchema.index({ customerId: 1, createdAt: -1 });
bookingSchema.index({ vendorId: 1, bookingStatus: 1, checkIn: 1 });
bookingSchema.index({ vendorId: 1, createdAt: -1 });
bookingSchema.index({ vendorId: 1, hotelId: 1, bookingStatus: 1, createdAt: -1 });
bookingSchema.index({ bookingStatus: 1, createdAt: -1 });
bookingSchema.index({ hotelId: 1, checkIn: 1 });
bookingSchema.index({ bookingStatus: 1, holdExpiresAt: 1 });
bookingSchema.index({ bookingStatus: 1, checkOut: 1 });
bookingSchema.index({ customerId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });
bookingSchema.index({ createdAt: -1 });
bookingSchema.set('toJSON', { transform: (_d, r) => { delete r.__v; return r; } });
export default mongoose.model('Booking', bookingSchema);
