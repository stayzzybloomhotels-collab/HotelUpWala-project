import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import env from '../config/env.js';
import { ROLES, USER_STATUS, PERMISSIONS, VENDOR_STAFF_PERMISSIONS } from '../constants/index.js';

const addressSchema = new mongoose.Schema({
  label: { type: String, trim: true, maxlength: 40 },
  line1: { type: String, trim: true, maxlength: 200 },
  line2: { type: String, trim: true, maxlength: 200 },
  city: { type: String, trim: true, maxlength: 80 },
  state: { type: String, trim: true, maxlength: 80 },
  postalCode: { type: String, trim: true, maxlength: 12 },
  country: { type: String, trim: true, default: 'India' },
  isDefault: { type: Boolean, default: false },
});

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254, match: /^\S+@\S+\.\S+$/ },
  mobile: { type: String, match: /^[6-9]\d{9}$/ }, // normalised 10-digit Indian mobile
  password: { type: String, required: true, select: false },
  profileImage: {
    url: String,
    publicId: String,
    storage: { type: String, enum: ['cloudinary', 'local'] },
    resourceType: String,
  },
  role: { type: String, enum: Object.values(ROLES), default: ROLES.CUSTOMER, index: true },
  vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
  vendorPermissions: { type: [{ type: String, enum: VENDOR_STAFF_PERMISSIONS }], default: [] },
  assignedHotels: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Hotel' }], default: [] },
  emailVerified: { type: Boolean, default: false },
  mobileVerified: { type: Boolean, default: false },
  status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE, index: true },
  statusReason: { type: String, maxlength: 500 },
  address: { type: addressSchema, default: undefined },
  savedAddresses: { type: [addressSchema], default: [], validate: [(v) => v.length <= 10, 'At most 10 saved addresses'] },
  lastLogin: Date,
  // Admin-only
  permissions: { type: [{ type: String, enum: PERMISSIONS }], default: [] },
  isSuperAdmin: { type: Boolean, default: false },
  // Security
  tokenVersion: { type: Number, default: 0 }, // bump to revoke every access token of the user
  failedLoginAttempts: { type: Number, default: 0 },
  lockUntil: Date,
  passwordChangedAt: Date,
}, { timestamps: true });

// Uniqueness is enforced by the database (race-safe). Email is stored lower-case; mobile as 10 digits.
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ mobile: 1 }, { unique: true, partialFilterExpression: { mobile: { $type: 'string' } } });
userSchema.index({ role: 1, status: 1, createdAt: -1 });
userSchema.index({ vendorId: 1, role: 1 });

userSchema.pre('save', async function hashPassword() {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, env.isTest ? 4 : 12);
  if (!this.isNew) this.passwordChangedAt = new Date();
});

userSchema.methods.comparePassword = function comparePassword(plain) { return bcrypt.compare(plain, this.password); };
userSchema.set('toJSON', {
  transform: (_d, r) => { delete r.password; delete r.__v; delete r.tokenVersion; delete r.failedLoginAttempts; delete r.lockUntil; return r; },
});

export default mongoose.model('User', userSchema);
