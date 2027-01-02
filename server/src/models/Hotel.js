import mongoose from "mongoose";
import { HOTEL_STATUS, PROPERTY_TYPES } from "../constants/index.js";

const imageSchema = new mongoose.Schema({
  url: { type: String, required: true },
  publicId: String,
  storage: {
    type: String,
    enum: ["cloudinary", "local", "external"],
    default: "cloudinary",
  },
  alt: String,
  category: {
    type: String,
    enum: ["exterior", "rooms", "bathroom", "dining", "amenities", "lobby", "surroundings", "other"],
    default: "other",
  },
  isPrimary: { type: Boolean, default: false },
  order: { type: Number, default: 0 },
});
const privacyPolicyVersionSchema = new mongoose.Schema({
  version: { type: Number, required: true },
  content: { type: String, required: true, maxlength: 20000 },
  status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending" },
  submittedAt: { type: Date, default: Date.now },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  rejectionReason: String,
  changeRequestId: mongoose.Schema.Types.ObjectId,
});
const changeRequestSchema = new mongoose.Schema({
  entityType: { type: String, enum: ["property", "room", "inventory"], default: "property" },
  operation: { type: String, default: "update" },
  roomId: { type: mongoose.Schema.Types.ObjectId, ref: "Room" },
  changes: { type: mongoose.Schema.Types.Mixed, default: {} },
  oldValue: mongoose.Schema.Types.Mixed,
  newValue: mongoose.Schema.Types.Mixed,
  privacyPolicyVersion: Number,
  status: { type: String, enum: ["pending", "approved", "rejected", "withdrawn"], default: "pending" },
  submittedAt: { type: Date, default: Date.now },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  rejectionReason: String,
});
const approvalHistorySchema = new mongoose.Schema({
  status: { type: String, enum: Object.values(HOTEL_STATUS), required: true },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reason: String,
  changedAt: { type: Date, default: Date.now },
});
const ruleSchema = new mongoose.Schema(
  {
    hoursBeforeCheckIn: { type: Number, required: true, min: 0 }, 
    refundPercent: { type: Number, required: true, min: 0, max: 100 }, 
  },
  { _id: false },
);
export const cancellationPolicySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["free", "moderate", "strict", "non_refundable", "custom"],
      default: "free",
    },
    rules: { type: [ruleSchema], default: undefined },
    description: String,
  },
  { _id: false },
);

const hotelSchema = new mongoose.Schema(
  {
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Vendor",
      required: true,
      index: true,
    },
    hotelName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 150,
    },
    identityKey: { type: String, select: false },
    slug: { type: String, required: true, unique: true, lowercase: true },
    description: { type: String, maxlength: 5000 },
    highlights: [String],
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: true,
    },
    propertyType: { type: String, enum: PROPERTY_TYPES, default: "Hotel" },
    address: {
      line1: { type: String, required: true, trim: true },
      line2: String,
      locality: String,
    },
    city: { type: String, required: true, trim: true },
    cityKey: { type: String, required: true, lowercase: true, index: true },
    state: { type: String, required: true, trim: true },
    country: { type: String, default: "India" },
    postalCode: { type: String, trim: true },
    latitude: { type: Number, min: -90, max: 90 },
    longitude: { type: Number, min: -180, max: 180 },
    location: {
      type: { type: String, enum: ["Point"] },
      coordinates: { type: [Number], default: undefined },
    },
    starRating: { type: Number, min: 1, max: 5, required: true },
    images: { type: [imageSchema], default: [] },
    amenities: [{ type: mongoose.Schema.Types.ObjectId, ref: "Amenity" }],
    facilities: [String], // free-text extras ("24x7 front desk", "Airport assistance")
    checkInTime: {
      type: String,
      default: "14:00",
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    checkOutTime: {
      type: String,
      default: "11:00",
      match: /^([01]\d|2[0-3]):[0-5]\d$/,
    },
    policies: {
      idRequired: { type: Boolean, default: true },
      petsAllowed: { type: Boolean, default: false },
      smokingAllowed: { type: Boolean, default: false },
      childPolicy: String,
      extraBedPolicy: String,
      other: [String],
    },
    cancellationPolicy: {
      type: cancellationPolicySchema,
      default: () => ({ type: "free" }),
    },
    contact: { phone: String, email: String, website: String }, 
    instantBooking: { type: Boolean, default: true }, 
    coupleFriendly: { type: Boolean, default: false },
    approvalStatus: {
      type: String,
      enum: Object.values(HOTEL_STATUS),
      default: HOTEL_STATUS.DRAFT,
      index: true,
    },
    privacyPolicyRequired: { type: Boolean, default: false },
    privacyPolicyDraft: { type: String, maxlength: 20000 },
    privacyPolicy: {
      content: { type: String, maxlength: 20000 },
      version: Number,
      approvedAt: Date,
      approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    },
    privacyPolicyVersions: { type: [privacyPolicyVersionSchema], default: [] },
    changeRequests: { type: [changeRequestSchema], default: [] },
    approvalHistory: { type: [approvalHistorySchema], default: [] },
    rejectionReason: String,
    suspensionReason: String,
    submittedAt: Date,
    approvedAt: Date,
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewFlag: { type: Boolean, default: false }, 
    featured: { type: Boolean, default: false },
    featuredOrder: { type: Number, min: 0, default: 0 },
    isActive: { type: Boolean, default: true }, 
    publiclyVisible: { type: Boolean, default: true },
    vendorActive: { type: Boolean, default: false },
    deletedAt: Date,
    startingPrice: { type: Number, default: 0 }, // denormalised min active-room base price (search without dates)
    averageRating: { type: Number, default: 0, min: 0, max: 10 }, // guest rating on a 0-10 scale (as on the static site)
    totalReviews: { type: Number, default: 0 },
    ratingBase: {
      rating: { type: Number, default: 0 },
      count: { type: Number, default: 0 },
    }, // imported historic rating (0-10) blended with on-platform reviews
    seed: { type: Boolean, default: false }, // demo data marker
  },
  { timestamps: true },
);

hotelSchema.index({
  approvalStatus: 1,
  isActive: 1,
  vendorActive: 1,
  cityKey: 1,
  startingPrice: 1,
});
hotelSchema.index({
  approvalStatus: 1,
  isActive: 1,
  vendorActive: 1,
  featured: -1,
  averageRating: -1,
});
hotelSchema.index({
  approvalStatus: 1,
  isActive: 1,
  vendorActive: 1,
  hotelName: 1,
});
hotelSchema.index({ category: 1 });
hotelSchema.index({ location: "2dsphere" }, { sparse: true });
hotelSchema.index({ vendorId: 1, approvalStatus: 1 });
hotelSchema.index({ identityKey: 1 }, { unique: true, sparse: true });

hotelSchema.pre("validate", async function syncDerived() {
  if (this.city) this.cityKey = this.city.trim().toLowerCase();
  if (typeof this.latitude === "number" && typeof this.longitude === "number") {
    this.location = {
      type: "Point",
      coordinates: [this.longitude, this.latitude],
    };
  }
});

hotelSchema.statics.publicFilter = () => ({
  approvalStatus: HOTEL_STATUS.APPROVED,
  isActive: true,
  vendorActive: true,
  publiclyVisible: { $ne: false },
  deletedAt: null,
});
hotelSchema.set("toJSON", {
  transform: (_d, r) => {
    delete r.__v;
    return r;
  },
});
export default mongoose.model("Hotel", hotelSchema);
