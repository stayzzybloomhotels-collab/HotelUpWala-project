import bcrypt from 'bcryptjs';
import { User, Vendor, PasswordReset, OTPVerification } from '../../../models/index.js';
import ApiError from '../../../utils/ApiError.js';
import env from '../../../config/env.js';
import { ROLES, USER_STATUS, OTP_PURPOSE } from '../../../constants/index.js';
import { normalizeMobile } from '../../../utils/phone.js';
import { randomToken, sha256 } from '../../../utils/crypto.js';
import { sendOtp, verifyOtp } from './otp.service.js';
import { assertSmsEnabled } from '../../../services/sms/index.js';
import { sendMail } from '../../../services/emailService.js';
import { resetPasswordEmail } from '../../../templates/email.js';
import { startSession, revokeAllForUser } from './token.service.js';
import { audit } from '../../audit/services/audit.service.js';

const MAX_FAILED = 5;
const LOCK_MS = 15 * 60_000;
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', env.isTest ? 4 : 12); // equalises timing for unknown accounts
const maskMobile = (mobile) => (mobile ? `${'*'.repeat(Math.max(0, mobile.length - 4))}${mobile.slice(-4)}` : '');

export async function findByIdentifier(identifier) {
  const id = String(identifier).trim();
  if (id.includes('@')) return { user: await User.findOne({ email: id.toLowerCase() }).select('+password'), kind: 'email' };
  const m = normalizeMobile(id);
  return { user: m ? await User.findOne({ mobile: m }).select('+password') : null, kind: 'mobile' };
}

async function createUser(data) {
  try { return await User.create(data); } catch (e) {
    if (e.code === 11000) {
      const f = Object.keys(e.keyPattern || {})[0];
      throw ApiError.conflict(f === 'mobile' ? 'This mobile number is already registered' : 'This email is already registered', 'ALREADY_REGISTERED', { field: f });
    }
    throw e;
  }
}

export async function registerCustomer(body) {
  const user = await createUser({ name: body.name, email: body.email, mobile: body.mobile, password: body.password, role: ROLES.CUSTOMER });
  return { user, otpSentTo: [], verificationPending: true };
}

export async function registerVendor(body) {
  const user = await createUser({ name: body.name, email: body.email, mobile: body.mobile, password: body.password, role: ROLES.VENDOR });
  try {
    await Vendor.create({
      userId: user._id, businessName: body.businessName, ownerName: body.ownerName || body.name,
      businessEmail: body.businessEmail || body.email, businessMobile: body.businessMobile || body.mobile, businessAddress: body.businessAddress,
    });
  } catch (e) { await User.deleteOne({ _id: user._id }); throw e; } // no orphan user without a vendor profile
  return { user, otpSentTo: [], verificationPending: true };
}

export async function verifyContact({ identifier, channel, otp }) {
  if (channel === 'mobile') assertSmsEnabled();
  const { user } = await findByIdentifier(identifier);
  // Same response for unknown accounts and wrong codes (no account enumeration through this endpoint).
  if (!user) throw ApiError.badRequest('Invalid or expired code', 'OTP_INVALID');
  const target = channel === 'email' ? user.email : user.mobile;
  if (!target) throw ApiError.badRequest('Invalid or expired code', 'OTP_INVALID');
  const purposes = [OTP_PURPOSE.REGISTER, OTP_PURPOSE.VERIFY_CONTACT];
  let lastErr;
  for (const purpose of purposes) {
    try { await verifyOtp({ target, purpose, otp }); lastErr = null; break; } catch (e) { lastErr = e; if (e.code !== 'OTP_INVALID') throw e; }
  }
  if (lastErr) throw lastErr;
  await User.updateOne({ _id: user._id }, { $set: channel === 'email' ? { emailVerified: true } : { mobileVerified: true } });
  return { verified: channel };
}

export async function resendOtp({ identifier, channel }) {
  if (channel === 'mobile') assertSmsEnabled();
  const { user } = await findByIdentifier(identifier);
  if (!user || user.role === ROLES.ADMIN) return { sent: true, resendAfterSeconds: 0 }; // do not reveal whether the account exists
  const already = channel === 'email' ? user.emailVerified : user.mobileVerified;
  if (already) return { sent: true, resendAfterSeconds: 0 };
  const result = await sendOtp({ user, channel, purpose: OTP_PURPOSE.VERIFY_CONTACT });
  return { sent: true, resendAfterSeconds: result.resendAfterSeconds };
}

export async function login(audience, { identifier, password }, req) {
  const { user } = await findByIdentifier(identifier);
  const invalid = () => ApiError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');
  const roleAllowed = audience === ROLES.VENDOR
    ? [ROLES.VENDOR, ROLES.VENDOR_STAFF].includes(user?.role)
    : user?.role === audience;
  if (!user || !roleAllowed) { await bcrypt.compare(password, DUMMY_HASH); throw invalid(); }
  if (user.lockUntil && user.lockUntil > new Date()) throw ApiError.tooMany('Account temporarily locked after too many failed attempts. Try again later.', 'ACCOUNT_LOCKED');
  const okPw = await user.comparePassword(password);
  if (!okPw) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    await User.updateOne({ _id: user._id }, attempts >= MAX_FAILED ? { $set: { failedLoginAttempts: 0, lockUntil: new Date(Date.now() + LOCK_MS) } } : { $set: { failedLoginAttempts: attempts } });
    throw invalid();
  }
  if (user.status !== USER_STATUS.ACTIVE) throw ApiError.forbidden(`Your account is ${user.status}. Contact support.`, 'ACCOUNT_NOT_ACTIVE');
  if (audience !== ROLES.ADMIN && !user.emailVerified && !user.mobileVerified) {
    const message = env.SMS_ENABLED
      ? 'Please verify your mobile number or email with a verification code before signing in.'
      : 'Your account is awaiting verification. Open Account Verification to request an email code; phone verification is temporarily unavailable.';
    throw new ApiError(403, message, 'UNVERIFIED_ACCOUNT', {
      recommendedChannel: env.SMS_ENABLED ? 'mobile' : 'email',
      email: user.email,
      maskedMobile: maskMobile(user.mobile),
      smsEnabled: env.SMS_ENABLED,
      emailVerified: Boolean(user.emailVerified),
      mobileVerified: Boolean(user.mobileVerified),
    });
  }
  await User.updateOne({ _id: user._id }, { $set: { failedLoginAttempts: 0, lastLogin: new Date() }, $unset: { lockUntil: 1 } });
  const tokens = await startSession(user, audience, req);
  if (audience === ROLES.ADMIN) await audit(req, { actor: user, action: 'admin.login', entityType: 'User', entityId: user._id, summary: 'Admin signed in' });
  return { user, ...tokens };
}

export async function forgotPassword({ email }, audience, req) {
  const user = await User.findOne({ email });
  if (user && user.status === USER_STATUS.ACTIVE) {
    await PasswordReset.updateMany({ userId: user._id, usedAt: null }, { $set: { usedAt: new Date() } }); // invalidate older links
    const token = randomToken(32);
    await PasswordReset.create({ userId: user._id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 30 * 60_000), requestIp: req?.ip });
    const base = (audience === ROLES.VENDOR ? env.vendorClientOrigins[0] : null)
      || env.customerClientOrigins[0]
      || '';
    const rolePath = user.role === ROLES.VENDOR_STAFF ? ROLES.VENDOR : user.role;
    const link = `${base}/${rolePath === 'customer' ? '' : `${rolePath}/`}reset-password?token=${token}`;
    await sendMail({ to: user.email, ...resetPasswordEmail({ name: user.name, link, minutes: 30 }) });
  }
  return { accepted: true }; // identical response whether or not the account exists or delivery succeeds
}

export async function resetPassword({ token, password }) {
  const rec = await PasswordReset.findOneAndUpdate(
    { tokenHash: sha256(token), usedAt: null, expiresAt: { $gt: new Date() } }, { $set: { usedAt: new Date() } }, { returnDocument: 'before' });
  if (!rec) throw ApiError.badRequest('This reset link is invalid or has expired', 'RESET_TOKEN_INVALID');
  const user = await User.findById(rec.userId).select('+password');
  user.password = password;
  user.tokenVersion += 1; user.failedLoginAttempts = 0; user.lockUntil = undefined;
  await user.save();
  await revokeAllForUser(user._id, 'password_reset');
  return { reset: true };
}

export async function changePassword(userId, { currentPassword, newPassword }, audience, req) {
  const user = await User.findById(userId).select('+password');
  if (!(await user.comparePassword(currentPassword))) throw ApiError.badRequest('Current password is incorrect', 'WRONG_PASSWORD');
  if (currentPassword === newPassword) throw ApiError.badRequest('New password must be different', 'SAME_PASSWORD');
  user.password = newPassword; user.tokenVersion += 1;
  await user.save();
  await revokeAllForUser(user._id, 'password_changed');
  const tokens = await startSession(user, audience, req); // keep the current device signed in
  return { user, ...tokens };
}
export { OTPVerification };
