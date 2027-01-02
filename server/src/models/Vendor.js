import mongoose from 'mongoose';
import { VENDOR_STATUS, KYC_STATUS, KYC_DOC_TYPES } from '../constants/index.js';

const kycDocSchema = new mongoose.Schema({
  type: { type: String, enum: KYC_DOC_TYPES, required: true },
  storage: { type: String, enum: ['cloudinary', 'local'], required: true },
  url: String,           // never serialised; admins receive short-lived signed access instead
  publicId: String,      // never serialised
  originalName: String,
  mimeType: String,
  size: Number,
  status: { type: String, enum: ['pending', 'verified', 'rejected'], default: 'pending' },
  remarks: String,
  uploadedAt: { type: Date, default: Date.now },
});
const profileChangeRequestSchema = new mongoose.Schema({
  changes: { type: mongoose.Schema.Types.Mixed, required: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  submittedAt: { type: Date, default: Date.now },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  rejectionReason: String,
});
const bankChangeRequestSchema = new mongoose.Schema({
  changes: { type: mongoose.Schema.Types.Mixed, required: true },
  proof: {
    storage: { type: String, enum: ['cloudinary', 'local'], required: true },
    url: String,
    publicId: String,
    originalName: String,
    mimeType: String,
    size: Number,
  },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'withdrawn'], default: 'pending' },
  submittedAt: { type: Date, default: Date.now },
  submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  rejectionReason: String,
});

const vendorSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  businessName: { type: String, required: true, trim: true, maxlength: 150 },
  ownerName: { type: String, required: true, trim: true, maxlength: 100 },
  businessEmail: { type: String, required: true, lowercase: true, trim: true },
  businessMobile: { type: String, required: true, match: /^[6-9]\d{9}$/ },
  businessAddress: {
    line1: { type: String, trim: true }, line2: { type: String, trim: true },
    city: { type: String, trim: true }, state: { type: String, trim: true },
    postalCode: { type: String, trim: true }, country: { type: String, default: 'India' },
  },
  profileChangeRequests: { type: [profileChangeRequestSchema], default: [] },
  bankChangeRequests: { type: [bankChangeRequestSchema], default: [] },
  about: { type: String, maxlength: 1500 },
  logo: { url: String, publicId: String },
  GSTIN: { type: String, uppercase: true, trim: true, match: /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/ },
  pan: {
    nameOnPan: { type: String, trim: true },
    numberEnc: String, // AES-256-GCM
    last4: String,
  },
  kycDocuments: { type: [kycDocSchema], default: [] },
  kycStatus: { type: String, enum: Object.values(KYC_STATUS), default: KYC_STATUS.NOT_SUBMITTED }, // "verificationStatus"
  kycSubmittedAt: Date,
  kycReviewedAt: Date,
  kycRemarks: String,
  bank: {
    accountHolderName: String,
    accountNumberEnc: String, // AES-256-GCM
    ifscEnc: String,
    accountLast4: String,
    bankName: String,
    branch: String,
    upiId: String,
  },
  approvalStatus: { type: String, enum: Object.values(VENDOR_STATUS), default: VENDOR_STATUS.PENDING, index: true },
  rejectionReason: String,
  suspensionReason: String,
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  approvedAt: Date,
  // Commission: custom overrides the platform default in Settings. Only admins may change it.
  commission: {
    mode: { type: String, enum: ['default', 'custom'], default: 'default' },
    percent: { type: Number, min: 0, max: 100 },
    setBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    setAt: Date,
  },
  rating: { type: Number, default: 0 },
  vendorCancellationCount: { type: Number, default: 0, min: 0 },
  vendorCancellationFlaggedAt: Date,
  // Short-lived lock that serialises balance-changing operations (payout requests) per vendor.
  balanceLock: { token: String, until: Date },
}, { timestamps: true });

vendorSchema.index({ approvalStatus: 1, createdAt: -1 });
vendorSchema.index({ businessName: 1 });
vendorSchema.virtual('isApproved').get(function isApproved() { return this.approvalStatus === VENDOR_STATUS.APPROVED; });

vendorSchema.set('toJSON', {
  virtuals: false,
  transform: (_d, r) => {
    delete r.__v; delete r.balanceLock;
    if (r.pan) { delete r.pan.numberEnc; }
    if (r.bank) { delete r.bank.accountNumberEnc; delete r.bank.ifscEnc; }
    if (r.bankChangeRequests) {
      r.bankChangeRequests = r.bankChangeRequests.map((request) => {
        const changes = request.changes || {};
        return {
          ...request,
          changes: {
            accountHolderName: changes.accountHolderName,
            accountNumberMasked: changes.accountLast4 ? `••••${changes.accountLast4}` : undefined,
            bankName: changes.bankName,
            branch: changes.branch,
            upiId: changes.upiId,
            ifscLast4: changes.ifscLast4,
          },
          proof: request.proof ? {
            originalName: request.proof.originalName,
            mimeType: request.proof.mimeType,
            size: request.proof.size,
          } : undefined,
        };
      });
    }
    if (r.kycDocuments) r.kycDocuments = r.kycDocuments.map(({ url, publicId, ...rest }) => rest); // eslint-disable-line no-unused-vars
    return r;
  },
});
export default mongoose.model('Vendor', vendorSchema);
