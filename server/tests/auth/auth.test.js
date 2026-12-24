import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { startApp, stopApp, api, bearer, makeUser, makeCustomer, makeVendor, makeAdmin, loginAs, PASSWORD, waitForOtp, waitForEmailOtp, M } from '../helpers/index.js';
import { smsOutbox } from '../../src/services/sms/index.js';

beforeAll(startApp); afterAll(stopApp);

describe('Customer registration, OTP verification and login', () => {
  const reg = { name: 'Asha Rao', email: 'Asha.Rao@Example.com', mobile: '+91 98765 11111', password: 'Sup3rSecret', acceptTerms: true };
  it('registers, blocks login until verified, verifies via OTP, then logs in', async () => {
    const r = await api().post('/api/v1/auth/register').send(reg);
    expect(r.status).toBe(201);
    expect(r.body.data.user.email).toBe('asha.rao@example.com');          // normalised
    expect(r.body.data.user.mobile).toBe('9876511111');                   // normalised
    expect(r.body.data.user.password).toBeUndefined();                    // never returned
    expect(JSON.stringify(r.body)).not.toMatch(/\$2[aby]\$/);             // no bcrypt hash anywhere
    expect(r.body.data.otp).toBeUndefined();                              // OTP is never in the response

    const blocked = await api().post('/api/v1/auth/login').send({ identifier: 'asha.rao@example.com', password: reg.password });
    expect(blocked.status).toBe(403); expect(blocked.body.error.code).toBe('UNVERIFIED_ACCOUNT');
    expect(blocked.body.error.details).toMatchObject({
      recommendedChannel: 'mobile',
      emailVerified: false,
      mobileVerified: false,
    });
    expect(blocked.body.data?.accessToken).toBeUndefined();
    expect(blocked.headers['set-cookie']).toBeUndefined();

    const bad = await api().post('/api/v1/auth/verify-otp').send({ identifier: '9876511111', channel: 'mobile', otp: '000000' });
    expect(bad.status).toBe(400);
    const mobileResend = await api().post('/api/v1/auth/resend-otp').send({ identifier: reg.email, channel: 'mobile' });
    expect(mobileResend.status).toBe(200);
    expect(mobileResend.body.data.resendAfterSeconds).toBe(30);
    const otp = await waitForOtp('9876511111');
    expect(otp).toMatch(/^\d{6}$/);
    const good = await api().post('/api/v1/auth/verify-otp').send({ identifier: '9876511111', channel: 'mobile', otp });
    expect(good.status).toBe(200);
    const reuse = await api().post('/api/v1/auth/verify-otp').send({ identifier: '9876511111', channel: 'mobile', otp });
    expect(reuse.status).toBe(400);                                       // one-time use

    const login = await api().post('/api/v1/auth/login').send({ identifier: '9876511111', password: reg.password }); // mobile login
    expect(login.status).toBe(200);
    expect(login.body.data.accessToken).toBeTruthy();
    expect(login.body.data.refreshToken).toBeUndefined();                 // refresh token only in cookie
    const cookie = login.headers['set-cookie'].join(';');
    expect(cookie).toMatch(/hw_rt_customer=/); expect(cookie).toMatch(/HttpOnly/i); expect(cookie).toMatch(/SameSite=Strict/i);
    const me = await api().get('/api/v1/auth/me').set(bearer(login.body.data.accessToken));
    expect(me.status).toBe(200); expect(me.body.data.user.name).toBe('Asha Rao');
  });
  it('email OTP also verifies', async () => {
    await api().post('/api/v1/auth/register').send({ name: 'Ravi K', email: 'ravi@example.com', mobile: '9876522222', password: 'Sup3rSecret', acceptTerms: true });
    expect((await api().post('/api/v1/auth/resend-otp').send({ identifier: 'ravi@example.com', channel: 'email' })).status).toBe(200);
    const otp = await waitForEmailOtp('ravi@example.com');
    expect(otp).toBeTruthy();
    expect((await api().post('/api/v1/auth/verify-otp').send({ identifier: 'ravi@example.com', channel: 'email', otp })).status).toBe(200);
    expect((await M.User.findOne({ email: 'ravi@example.com' })).emailVerified).toBe(true);
  });
  it('resumes pending customer and vendor verification only after valid credentials, then preserves pending vendor approval', async () => {
    const customer = { name: 'Resume Customer', email: 'resume.customer@example.com', mobile: '9876571001', password: 'Sup3rSecret', acceptTerms: true };
    expect((await api().post('/api/v1/auth/register').send(customer)).status).toBe(201);
    expect((await api().post('/api/v1/auth/login').send({ identifier: customer.email, password: 'WrongPassword1' })).status).toBe(401);
    const customerPending = await api().post('/api/v1/auth/login').send({ identifier: customer.email, password: customer.password });
    expect(customerPending.status).toBe(403);
    expect(customerPending.body.error.code).toBe('UNVERIFIED_ACCOUNT');
    expect(customerPending.body.error.details).toMatchObject({
      email: customer.email,
      emailVerified: false,
      mobileVerified: false,
      recommendedChannel: customerPending.body.error.details.smsEnabled ? 'mobile' : 'email',
    });
    expect(customerPending.body.data?.accessToken).toBeUndefined();
    expect(customerPending.headers['set-cookie']).toBeUndefined();
    const customerRequest = await api().post('/api/v1/auth/resend-otp').send({ identifier: customer.email, channel: 'email' });
    expect(customerRequest.body.data.resendAfterSeconds).toBe(30);
    const customerOtp = await waitForEmailOtp(customer.email);
    expect((await api().post('/api/v1/auth/verify-otp').send({ identifier: customer.email, channel: 'email', otp: customerOtp })).status).toBe(200);
    expect((await api().post('/api/v1/auth/login').send({ identifier: customer.email, password: customer.password })).status).toBe(200);

    const vendor = { name: 'Resume Vendor', email: 'resume.vendor@example.com', mobile: '9876571002', password: 'Sup3rSecret', businessName: 'Resume Hotel', acceptTerms: true };
    expect((await api().post('/api/v1/vendor/auth/register').send(vendor)).status).toBe(201);
    expect((await api().post('/api/v1/vendor/auth/login').send({ identifier: vendor.email, password: 'WrongPassword1' })).status).toBe(401);
    const vendorPending = await api().post('/api/v1/vendor/auth/login').send({ identifier: vendor.email, password: vendor.password });
    expect(vendorPending.status).toBe(403);
    expect(vendorPending.body.error.code).toBe('UNVERIFIED_ACCOUNT');
    expect(vendorPending.body.error.details).toMatchObject({
      email: vendor.email,
      emailVerified: false,
      mobileVerified: false,
      recommendedChannel: vendorPending.body.error.details.smsEnabled ? 'mobile' : 'email',
    });
    expect(vendorPending.body.data?.accessToken).toBeUndefined();
    expect(vendorPending.headers['set-cookie']).toBeUndefined();
    expect((await api().post('/api/v1/vendor/auth/resend-otp').send({ identifier: vendor.email, channel: 'email' })).status).toBe(200);
    const vendorOtp = await waitForEmailOtp(vendor.email);
    expect((await api().post('/api/v1/vendor/auth/verify-otp').send({ identifier: vendor.email, channel: 'email', otp: vendorOtp })).status).toBe(200);
    const vendorLogin = await api().post('/api/v1/vendor/auth/login').send({ identifier: vendor.email, password: vendor.password });
    expect(vendorLogin.status).toBe(200);
    expect(vendorLogin.body.data.vendor.approvalStatus).toBe('pending');
    expect((await M.Vendor.findOne({ businessEmail: vendor.email })).approvalStatus).toBe('pending');
  });
  it('rejects duplicate email/mobile (race-safe unique indexes) and weak input', async () => {
    const dup = await api().post('/api/v1/auth/register').send(reg);
    expect(dup.status).toBe(409);
    const [a, b] = await Promise.all([1, 2].map(() => api().post('/api/v1/auth/register').send({ name: 'Racer', email: 'race@example.com', mobile: '9876533333', password: 'Sup3rSecret', acceptTerms: true })));
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    expect((await M.User.countDocuments({ email: 'race@example.com' }))).toBe(1);
    const weak = await api().post('/api/v1/auth/register').send({ name: 'X', email: 'bad', mobile: '123', password: 'short', acceptTerms: false });
    expect(weak.status).toBe(400); expect(weak.body.error.details.length).toBeGreaterThan(3);
  });
  it('lets existing pending customer and vendor accounts request and complete verification', async () => {
    const customer = { name: 'Pending Customer', email: 'pending.customer@example.com', mobile: '9876570001', password: 'Sup3rSecret', acceptTerms: true };
    expect((await api().post('/api/v1/auth/register').send(customer)).status).toBe(201);
    expect((await api().post('/api/v1/auth/resend-otp').send({ identifier: customer.email, channel: 'mobile' })).status).toBe(200);
    const customerOtp = await waitForOtp(customer.mobile);
    expect((await api().post('/api/v1/auth/verify-otp').send({ identifier: customer.email, channel: 'mobile', otp: customerOtp })).status).toBe(200);

    const vendor = { name: 'Pending Vendor', email: 'pending.vendor@example.com', mobile: '9876570002', password: 'Sup3rSecret', businessName: 'Pending Hotel', acceptTerms: true };
    expect((await api().post('/api/v1/vendor/auth/register').send(vendor)).status).toBe(201);
    expect((await api().post('/api/v1/vendor/auth/resend-otp').send({ identifier: vendor.email, channel: 'mobile' })).status).toBe(200);
    const vendorOtp = await waitForOtp(vendor.mobile);
    expect((await api().post('/api/v1/vendor/auth/verify-otp').send({ identifier: vendor.email, channel: 'mobile', otp: vendorOtp })).status).toBe(200);
    const pendingVendor = await M.Vendor.findOne({ businessEmail: vendor.email });
    expect(pendingVendor.approvalStatus).toBe('pending');
    expect((await M.User.findOne({ email: vendor.email })).mobileVerified).toBe(true);
  });
  it('OTP attempt limit locks the code', async () => {
    await api().post('/api/v1/auth/register').send({ name: 'Limit Test', email: 'limit@example.com', mobile: '9876544444', password: 'Sup3rSecret', acceptTerms: true });
    expect((await api().post('/api/v1/auth/resend-otp').send({ identifier: 'limit@example.com', channel: 'mobile' })).status).toBe(200);
    const real = await waitForOtp('9876544444');
    for (let i = 0; i < 5; i += 1) await api().post('/api/v1/auth/verify-otp').send({ identifier: '9876544444', channel: 'mobile', otp: real === '111111' ? '222222' : '111111' });
    const after = await api().post('/api/v1/auth/verify-otp').send({ identifier: '9876544444', channel: 'mobile', otp: real });
    expect(after.status).toBe(429); expect(after.body.error.code).toBe('OTP_ATTEMPTS_EXCEEDED');
  });
  it('login failure is generic, accounts lock after repeated failures', async () => {
    const u = await makeUser('customer');
    const unknown = await api().post('/api/v1/auth/login').send({ identifier: 'nobody@test.local', password: 'Whatever1' });
    const wrong = await api().post('/api/v1/auth/login').send({ identifier: u.email, password: 'Wrong1234' });
    expect(unknown.status).toBe(401); expect(wrong.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrong.body.error.message);   // no account enumeration
    for (let i = 0; i < 4; i += 1) await api().post('/api/v1/auth/login').send({ identifier: u.email, password: 'Wrong1234' });
    const locked = await api().post('/api/v1/auth/login').send({ identifier: u.email, password: PASSWORD });
    expect(locked.status).toBe(429); expect(locked.body.error.code).toBe('ACCOUNT_LOCKED');
  });
});

describe('Token lifecycle: refresh rotation, reuse detection, logout, revocation', () => {
  it('rotates refresh tokens and revokes the family when an old one is replayed', async () => {
    const u = await makeUser('customer');
    const l = await loginAs(u);
    const c1 = l.cookies.map((c) => c.split(';')[0]).join('; ');
    const r1 = await api().post('/api/v1/auth/refresh').set('Cookie', c1);
    expect(r1.status).toBe(200); expect(r1.body.data.accessToken).toBeTruthy();
    const c2 = r1.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ');
    expect(c2).not.toBe(c1);
    const replay = await api().post('/api/v1/auth/refresh').set('Cookie', c1);           // stolen/old token
    expect(replay.status).toBe(401); expect(replay.body.error.code).toBe('REFRESH_REUSE');
    const afterTheft = await api().post('/api/v1/auth/refresh').set('Cookie', c2);       // legit holder is also cut off
    expect(afterTheft.status).toBe(401);
    expect((await api().post('/api/v1/auth/refresh')).status).toBe(401);                 // no cookie
  });
  it('logout revokes the session immediately; logout-all and password change revoke every access token', async () => {
    const u = await makeUser('customer');
    const a = await loginAs(u); const b = await loginAs(u);
    expect((await api().get('/api/v1/auth/me').set(bearer(a.token))).status).toBe(200);
    expect((await api().post('/api/v1/auth/logout').set(bearer(a.token))).status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(a.token))).status).toBe(401);  // same access token now dead
    expect((await api().get('/api/v1/auth/me').set(bearer(b.token))).status).toBe(200);  // other device unaffected
    const chg = await api().post('/api/v1/auth/change-password').set(bearer(b.token)).send({ currentPassword: PASSWORD, newPassword: 'N3wPassword!' });
    expect(chg.status).toBe(200);
    expect((await api().get('/api/v1/auth/me').set(bearer(b.token))).status).toBe(401);  // old token revoked by tokenVersion
    expect((await api().get('/api/v1/auth/me').set(bearer(chg.body.data.accessToken))).status).toBe(200);
  });
  it('blocked accounts lose access instantly', async () => {
    const u = await makeUser('customer'); const l = await loginAs(u);
    await M.User.updateOne({ _id: u._id }, { status: 'blocked' });
    const r = await api().get('/api/v1/auth/me').set(bearer(l.token));
    expect(r.status).toBe(403); expect(r.body.error.code).toBe('ACCOUNT_NOT_ACTIVE');
    expect((await api().post('/api/v1/auth/login').send({ identifier: u.email, password: PASSWORD })).status).toBe(403);
  });
  it('rejects forged / malformed tokens', async () => {
    expect((await api().get('/api/v1/auth/me')).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set('Authorization', 'Bearer abc.def.ghi')).status).toBe(401);
  });
});

describe('Forgot / reset password', () => {
  it('sends a single-use, expiring link and gives the same answer for unknown emails', async () => {
    const u = await makeUser('customer');
    const known = await api().post('/api/v1/auth/forgot-password').send({ email: u.email });
    const unknown = await api().post('/api/v1/auth/forgot-password').send({ email: 'ghost@test.local' });
    expect(known.status).toBe(200); expect(unknown.status).toBe(200); expect(known.body).toEqual(unknown.body);
    expect(known.body.data).toEqual({ accepted: true });
    const { emailOutbox } = await import('../../src/services/emailService.js');
    const mail = [...emailOutbox].reverse().find((e) => e.to === u.email && /Reset/.test(e.subject));
    const token = mail.html.match(/token=([a-f0-9]+)/)[1];
    expect((await api().post('/api/v1/auth/reset-password').send({ token, password: 'Brand7NewPass' })).status).toBe(200);
    expect((await api().post('/api/v1/auth/reset-password').send({ token, password: 'Another7Pass' })).status).toBe(400); // used once
    expect((await api().post('/api/v1/auth/login').send({ identifier: u.email, password: 'Brand7NewPass' })).status).toBe(200);
    expect((await api().post('/api/v1/auth/reset-password').send({ token: 'a'.repeat(64), password: 'Brand7NewPass' })).status).toBe(400);
  });

  it('sends vendor password-reset links to the separate vendor portal', async () => {
    const vendor = await makeVendor({ approved: false });
    const response = await api().post('/api/v1/vendor/auth/forgot-password').send({ email: vendor.user.email });
    expect(response.status).toBe(200);
    const { emailOutbox } = await import('../../src/services/emailService.js');
    const mail = [...emailOutbox].reverse().find((email) => email.to === vendor.user.email && /Reset/.test(email.subject));
    expect(mail.html).toContain('http://localhost:5174/vendor/reset-password');
  });
});

describe('Vendor and admin authentication', () => {
  it('vendor registers (pending), verifies, logs in; customer credentials do not work on the vendor endpoint', async () => {
    const r = await api().post('/api/v1/vendor/auth/register').send({ name: 'Vik Owner', email: 'vik@hotel.com', mobile: '9876555555', password: 'Sup3rSecret', businessName: 'Vik Hotels', acceptTerms: true });
    expect(r.status).toBe(201);
    const v = await M.Vendor.findOne({ businessEmail: 'vik@hotel.com' });
    expect(v.approvalStatus).toBe('pending'); expect(v.kycStatus).toBe('not_submitted');
    expect((await api().post('/api/v1/vendor/auth/resend-otp').send({ identifier: 'vik@hotel.com', channel: 'mobile' })).status).toBe(200);
    await api().post('/api/v1/vendor/auth/verify-otp').send({ identifier: '9876555555', channel: 'mobile', otp: await waitForOtp('9876555555') });
    const login = await api().post('/api/v1/vendor/auth/login').send({ identifier: 'vik@hotel.com', password: 'Sup3rSecret' });
    expect(login.status).toBe(200); expect(login.body.data.vendor.approvalStatus).toBe('pending');
    expect(login.headers['set-cookie'].join()).toMatch(/hw_rt_vendor=/);
    const cust = await makeUser('customer');
    expect((await api().post('/api/v1/vendor/auth/login').send({ identifier: cust.email, password: PASSWORD })).status).toBe(401);
  });
  it('there is no public admin registration; admin login works only for admins', async () => {
    expect((await api().post('/api/v1/admin/auth/register').send({ name: 'Evil', email: 'e@e.com', password: 'Sup3rSecret1' })).status).toBe(404);
    const reg = await api().post('/api/v1/auth/register').send({ name: 'Evil Admin', email: 'evil@x.com', mobile: '9876566666', password: 'Sup3rSecret', acceptTerms: true, role: 'admin' });
    expect(reg.status).toBe(201);
    expect((await M.User.findOne({ email: 'evil@x.com' })).role).toBe('customer');        // role cannot be injected
    const adm = await makeAdmin();
    expect(adm.token).toBeTruthy();
    const cust = await makeUser('customer');
    expect((await api().post('/api/v1/admin/auth/login').send({ identifier: cust.email, password: PASSWORD })).status).toBe(401);
    const audit = await M.AuditLog.findOne({ action: 'admin.login' });
    expect(audit).toBeTruthy();
  });
  it('role isolation on the /me endpoints (invalid role access)', async () => {
    const c = await makeCustomer(); const v = await makeVendor(); const a = await makeAdmin();
    expect((await api().get('/api/v1/vendor/auth/me').set(bearer(c.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/auth/me').set(bearer(c.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/auth/me').set(bearer(v.token))).status).toBe(403);
    expect((await api().get('/api/v1/auth/me').set(bearer(a.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/auth/me').set(bearer(a.token))).status).toBe(200);
  });
  it('NoSQL operator injection in login is rejected/neutralised', async () => {
    await makeUser('customer', { email: 'victim@test.local' });
    const r = await api().post('/api/v1/auth/login').send({ identifier: { $ne: '' }, password: { $ne: '' } });
    expect(r.status).toBe(400);
  });
});
