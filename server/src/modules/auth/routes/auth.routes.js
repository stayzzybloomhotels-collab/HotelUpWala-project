import { Router } from 'express';
import { validate } from '../../../middlewares/validate.js';
import { authenticate, authorize } from '../../../middlewares/auth.js';
import { loginLimiter, otpLimiter, authLimiter } from '../../../middlewares/rateLimit.js';
import { authController } from '../controllers/auth.controller.js';
import * as v from '../validators/auth.validator.js';
import { ROLES } from '../../../constants/index.js';

/** Builds the auth router for one audience: customer (/auth), vendor (/vendor/auth) or admin (/admin/auth). */
export function buildAuthRouter(audience) {
  const r = Router();
  const c = authController(audience);
  const guard = [authenticate, authorize(...(audience === 'vendor' ? [ROLES.VENDOR, ROLES.VENDOR_STAFF] : [audience]))];
  if (audience !== 'admin') { // there is deliberately NO public admin registration
    r.get('/verification-options', c.verificationOptions);
    r.post('/register', authLimiter, validate({ body: audience === 'vendor' ? v.registerVendor : v.registerCustomer }), c.register);
    r.post('/verify-otp', otpLimiter, validate({ body: v.verifyOtp }), c.verifyOtp);
    r.post('/resend-otp', otpLimiter, validate({ body: v.resendOtp }), c.resendOtp);
  }
  r.post('/login', loginLimiter, validate({ body: v.login }), c.login);
  r.post('/refresh', authLimiter, c.refresh);
  r.post('/logout', authenticate, c.logout);
  r.post('/logout-all', ...guard, c.logoutAll);
  r.post('/forgot-password', otpLimiter, validate({ body: v.forgotPassword }), c.forgotPassword);
  r.post('/reset-password', authLimiter, validate({ body: v.resetPassword }), c.resetPassword);
  r.post('/change-password', ...guard, validate({ body: v.changePassword }), c.changePassword);
  r.get('/me', ...guard, c.me);
  return r;
}
