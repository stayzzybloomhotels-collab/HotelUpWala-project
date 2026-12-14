import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { User, Vendor } from '../../../models/index.js';
import env from '../../../config/env.js';
import * as auth from '../services/auth.service.js';
import { cookieName, cookieOptions, rotateSession, revokeFamilyByToken, revokeAllForUser, revokeFamily } from '../services/token.service.js';
import { ROLES } from '../../../constants/index.js';

const setCookie = (res, aud, token) => res.cookie(cookieName(aud), token, cookieOptions(aud));
const clearCookie = (res, aud) => res.clearCookie(cookieName(aud), { ...cookieOptions(aud), maxAge: undefined });
const safe = (u) => (u?.toJSON ? u.toJSON() : u);

/** One controller factory serves the three audiences so behaviour cannot drift between customer, vendor and admin. */
export const authController = (audience) => ({
  verificationOptions: asyncHandler(async (_req, res) => ok(res, { smsEnabled: env.SMS_ENABLED })),
  register: asyncHandler(async (req, res) => {
    const body = req.valid.body;
    const r = audience === 'vendor' ? await auth.registerVendor(body) : await auth.registerCustomer(body);
    const message = env.SMS_ENABLED
      ? 'Registration successful. Choose email or mobile verification on the next page to request a code.'
      : 'Registration successful. Choose email verification on the next page; phone verification is temporarily unavailable.';
    created(res, {
      user: safe(r.user),
      otpSentTo: r.otpSentTo,
      verificationPending: true,
      smsEnabled: env.SMS_ENABLED,
      message,
    });
  }),
  login: asyncHandler(async (req, res) => {
    const r = await auth.login(audience, req.valid.body, req);
    setCookie(res, audience, r.refreshToken);
    const vendor = audience === 'vendor'
      ? (r.user.role === ROLES.VENDOR_STAFF
        ? await Vendor.findById(r.user.vendorId)
        : await Vendor.findOne({ userId: r.user._id }))
      : null;
    const extra = audience === 'vendor' ? { vendor: vendor?.toJSON() } : {};
    ok(res, { user: safe(r.user), accessToken: r.accessToken, ...extra });
  }),
  verifyOtp: asyncHandler(async (req, res) => ok(res, await auth.verifyContact(req.valid.body))),
  resendOtp: asyncHandler(async (req, res) => ok(res, await auth.resendOtp(req.valid.body))),
  refresh: asyncHandler(async (req, res) => {
    const presented = req.cookies?.[cookieName(audience)];
    if (!presented) throw ApiError.unauthorized('No refresh token', 'NO_REFRESH_TOKEN');
    try {
      const r = await rotateSession(presented, audience, req, async (id) => {
        const u = await User.findById(id);
        const roleAllowed = audience === 'vendor'
          ? [ROLES.VENDOR, ROLES.VENDOR_STAFF].includes(u?.role)
          : u?.role === audience;
        if (!u || u.status !== 'active' || !roleAllowed) throw ApiError.unauthorized('Session is no longer valid', 'SESSION_REVOKED');
        return u;
      });
      setCookie(res, audience, r.refreshToken);
      ok(res, { accessToken: r.accessToken, user: safe(r.user) });
    } catch (e) { clearCookie(res, audience); throw e; }
  }),
  logout: asyncHandler(async (req, res) => {
    if (req.sessionId) await revokeFamily(req.sessionId); else await revokeFamilyByToken(req.cookies?.[cookieName(audience)]);
    clearCookie(res, audience); ok(res, { loggedOut: true });
  }),
  logoutAll: asyncHandler(async (req, res) => {
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 } });
    await revokeAllForUser(req.user._id, 'logout_all');
    clearCookie(res, audience); ok(res, { loggedOut: true });
  }),
  forgotPassword: asyncHandler(async (req, res) => ok(res, await auth.forgotPassword(req.valid.body, audience, req))),
  resetPassword: asyncHandler(async (req, res) => { clearCookie(res, audience); ok(res, await auth.resetPassword(req.valid.body)); }),
  changePassword: asyncHandler(async (req, res) => {
    const r = await auth.changePassword(req.user._id, req.valid.body, audience, req);
    setCookie(res, audience, r.refreshToken);
    ok(res, { accessToken: r.accessToken, message: 'Password changed. Other devices were signed out.' });
  }),
  me: asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    const vendor = audience === 'vendor'
      ? (user.role === ROLES.VENDOR_STAFF
        ? await Vendor.findById(user.vendorId)
        : await Vendor.findOne({ userId: user._id }))
      : null;
    const extra = audience === 'vendor' ? { vendor: vendor?.toJSON() } : {};
    ok(res, { user: safe(user), ...extra });
  }),
});
