import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { User, Vendor, AuditLog, ContactMessage, SupportTicket, Notification, Settings } from '../../../models/index.js';
import { PERMISSIONS } from '../../../constants/index.js';
import { getSettings, updateSettings } from '../../../services/settingsService.js';
import { notify } from '../../notifications/services/notification.service.js';
import { emitToUser } from '../../../sockets/index.js';
import { revokeAllForUser } from '../../auth/services/token.service.js';
import { audit } from '../../audit/services/audit.service.js';
import { parseDateOnly, addDays } from '../../../utils/dates.js';
import { escapeRegex } from '../../../utils/slug.js';

// ------------------------------------------------------------ settings & commission
export const getSettingsH = asyncHandler(async (_req, res) => ok(res, await getSettings({ fresh: true })));
export const patchSettings = asyncHandler(async (req, res) => {
  const before = await getSettings({ fresh: true });
  const after = await updateSettings(req.valid.body, req.user._id);
  await audit(req, { action: 'settings.update', entityType: 'Settings', entityId: after._id, before: Object.fromEntries(Object.keys(req.valid.body).map((k) => [k, before[k]])), after: req.valid.body, summary: Object.keys(req.valid.body).join(', ') });
  ok(res, after);
});
/** Platform default commission. Applies to FUTURE bookings only: existing bookings keep their commission snapshot. */
export const setDefaultCommission = asyncHandler(async (req, res) => {
  const before = (await getSettings({ fresh: true })).commissionDefaultPercent;
  const after = await updateSettings({ commissionDefaultPercent: req.valid.body.percent }, req.user._id);
  await audit(req, { action: 'commission.default.set', entityType: 'Settings', entityId: after._id, before: { percent: before }, after: { percent: req.valid.body.percent } });
  ok(res, { commissionDefaultPercent: after.commissionDefaultPercent });
});

// ------------------------------------------------------------ audit logs
export const auditLogs = asyncHandler(async (req, res) => {
  const { page, limit, actorId, action, entityType, entityId, from, to } = req.valid.query;
  const f = { ...(actorId && { actorId }), ...(action && { action: { $regex: `^${escapeRegex(action)}` } }), ...(entityType && { entityType }), ...(entityId && { entityId }) };
  if (from || to) f.createdAt = { ...(from && { $gte: parseDateOnly(from) }), ...(to && { $lt: addDays(parseDateOnly(to), 1) }) };
  const [items, total] = await Promise.all([AuditLog.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('actorId', 'name email role').lean(), AuditLog.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});

// ------------------------------------------------------------ roles & permissions
export const permissions = asyncHandler(async (_req, res) => ok(res, PERMISSIONS));
export const listAdmins = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const [items, total] = await Promise.all([User.find({ role: 'admin' }).sort({ createdAt: 1 }).skip((page - 1) * limit).limit(limit), User.countDocuments({ role: 'admin' })]);
  paginated(res, items.map((u) => u.toJSON()), { page, limit, total });
});
const canGrant = (actor, perms) => actor.isSuperAdmin || perms.every((p) => actor.permissions?.includes(p));
export const createAdmin = asyncHandler(async (req, res) => {
  const b = req.valid.body;
  if (b.isSuperAdmin && !req.user.isSuperAdmin) throw ApiError.forbidden('Only a super admin can create another super admin', 'PERMISSION_DENIED');
  if (!canGrant(req.user, b.permissions)) throw ApiError.forbidden('You cannot grant permissions you do not hold', 'PERMISSION_DENIED');
  const u = await User.create({ name: b.name, email: b.email, mobile: b.mobile, password: b.password, role: 'admin', permissions: b.permissions, isSuperAdmin: Boolean(b.isSuperAdmin), emailVerified: true, mobileVerified: Boolean(b.mobile) });
  await audit(req, { action: 'admin.create', entityType: 'User', entityId: u._id, after: { email: u.email, permissions: u.permissions, isSuperAdmin: u.isSuperAdmin } });
  created(res, u.toJSON());
});
export const updateAdmin = asyncHandler(async (req, res) => {
  const u = await User.findOne({ _id: req.valid.params.id, role: 'admin' });
  if (!u) throw ApiError.notFound('Admin not found');
  if (String(u._id) === String(req.user._id)) throw ApiError.forbidden('You cannot change your own role, permissions or status', 'PERMISSION_DENIED');
  if (u.isSuperAdmin && !req.user.isSuperAdmin) throw ApiError.forbidden('Only a super admin can modify a super admin', 'PERMISSION_DENIED');
  const b = req.valid.body; const before = { permissions: u.permissions, status: u.status };
  if (b.permissions) { if (!canGrant(req.user, b.permissions)) throw ApiError.forbidden('You cannot grant permissions you do not hold', 'PERMISSION_DENIED'); u.permissions = b.permissions; }
  if (b.name) u.name = b.name;
  if (b.status) u.status = b.status;
  if (b.isSuperAdmin !== undefined) { if (!req.user.isSuperAdmin) throw ApiError.forbidden('Only a super admin can change super-admin status', 'PERMISSION_DENIED'); u.isSuperAdmin = b.isSuperAdmin; }
  u.tokenVersion += 1; // role/permission changes take effect immediately: old tokens die
  await u.save(); await revokeAllForUser(u._id, 'admin_updated');
  await audit(req, { action: 'admin.update', entityType: 'User', entityId: u._id, before, after: { permissions: u.permissions, status: u.status, isSuperAdmin: u.isSuperAdmin } });
  ok(res, u.toJSON());
});

// ------------------------------------------------------------ customer/vendor email verification
export const userVerificationStatus = asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.valid.query.email })
    .select('email role emailVerified mobileVerified')
    .lean();
  if (!user) throw ApiError.notFound('Account not found', 'ACCOUNT_NOT_FOUND');

  const result = {
    userId: user._id,
    email: user.email,
    accountType: user.role,
    emailVerified: Boolean(user.emailVerified),
    mobileVerified: Boolean(user.mobileVerified),
  };
  if (user.role === 'vendor') {
    const vendor = await Vendor.findOne({ userId: user._id }).select('approvalStatus kycStatus').lean();
    result.vendor = vendor
      ? { approvalStatus: vendor.approvalStatus, kycStatus: vendor.kycStatus }
      : null;
  }
  ok(res, result);
});

export const verifyUserEmail = asyncHandler(async (req, res) => {
  const { email, reason } = req.valid.body;
  const user = await User.findOne({ email }).select('email role emailVerified mobileVerified');
  if (!user) throw ApiError.notFound('Account not found', 'ACCOUNT_NOT_FOUND');
  if (!['customer', 'vendor'].includes(user.role)) {
    throw ApiError.forbidden('Manual email verification is limited to customer and vendor accounts', 'ACCOUNT_ROLE_NOT_SUPPORTED');
  }

  const wasVerified = Boolean(user.emailVerified);
  if (!wasVerified) {
    await User.updateOne(
      { _id: user._id, emailVerified: { $ne: true } },
      { $set: { emailVerified: true } },
    );
  }
  const updated = await User.findById(user._id).select('email role emailVerified mobileVerified').lean();
  if (!updated?.emailVerified) throw ApiError.conflict('Email verification status could not be updated', 'VERIFICATION_UPDATE_FAILED');

  await audit(req, {
    action: 'user.email.verify.manual',
    entityType: 'User',
    entityId: user._id,
    before: { emailVerified: wasVerified, accountType: user.role },
    after: { emailVerified: true, accountType: user.role },
    summary: reason,
  });
  ok(res, {
    userId: updated._id,
    email: updated.email,
    accountType: updated.role,
    emailVerified: true,
    mobileVerified: Boolean(updated.mobileVerified),
    alreadyVerified: wasVerified,
  });
});

// ------------------------------------------------------------ inbox: contact messages & support tickets
export const contactMessages = asyncHandler(async (req, res) => {
  const { page, limit, status } = req.valid.query;
  const f = { subject: { $ne: 'Newsletter subscription' }, ...(status && { status }) };
  const [items, total] = await Promise.all([ContactMessage.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), ContactMessage.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});
export const newsletterSubscribers = asyncHandler(async (req, res) => {
  const { page, limit, q } = req.valid.query;
  const f = { subject: 'Newsletter subscription', ...(q ? { email: { $regex: escapeRegex(q), $options: 'i' } } : {}) };
  const [items, total] = await Promise.all([ContactMessage.find(f).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).select('email status createdAt').lean(), ContactMessage.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});
export const removeNewsletterSubscriber = asyncHandler(async (req, res) => {
  const deleted = await ContactMessage.findOneAndDelete({ _id: req.valid.params.id, subject: 'Newsletter subscription' });
  if (!deleted) throw ApiError.notFound('Subscriber not found');
  await audit(req, { action: 'newsletter.delete', entityType: 'ContactMessage', entityId: deleted._id, summary: deleted.email });
  ok(res, { deleted: true });
});
export const updateContact = asyncHandler(async (req, res) => {
  const m = await ContactMessage.findByIdAndUpdate(req.valid.params.id, { $set: { ...req.valid.body, handledBy: req.user._id } }, { returnDocument: 'after' });
  if (!m) throw ApiError.notFound('Message not found');
  await audit(req, { action: 'contact.update', entityType: 'ContactMessage', entityId: m._id, summary: m.status });
  ok(res, m);
});
export const tickets = asyncHandler(async (req, res) => {
  const { page, limit, status, priority, category } = req.valid.query;
  const f = { ...(status && { status }), ...(priority && { priority }), ...(category && { category }) };
  const [items, total] = await Promise.all([SupportTicket.find(f).sort({ updatedAt: -1 }).skip((page - 1) * limit).limit(limit).select('-messages').populate('userId', 'name email').populate('hotelId', 'hotelName').lean(), SupportTicket.countDocuments(f)]);
  paginated(res, items, { page, limit, total });
});
export const ticketDetail = asyncHandler(async (req, res) => { const t = await SupportTicket.findById(req.valid.params.id).populate('userId', 'name email mobile role').populate('hotelId', 'hotelName').lean(); if (!t) throw ApiError.notFound('Ticket not found'); ok(res, t); });
export const ticketReply = asyncHandler(async (req, res) => {
  const t = await SupportTicket.findById(req.valid.params.id);
  if (!t) throw ApiError.notFound('Ticket not found');
  t.messages.push({ senderId: req.user._id, senderRole: 'admin', message: req.valid.body.message });
  if (t.status === 'open') t.status = 'in_progress';
  if (!t.assignedTo) t.assignedTo = req.user._id;
  await t.save();
  await notify(t.userId, { type: 'support_reply', title: `Reply on ${t.ticketNumber}`, message: req.valid.body.message.slice(0, 140), data: { ticketId: t._id } });
  ok(res, t);
});
export const ticketUpdate = asyncHandler(async (req, res) => {
  const t = await SupportTicket.findById(req.valid.params.id);
  if (!t) throw ApiError.notFound('Ticket not found');
  Object.assign(t, req.valid.body);
  if (req.valid.body.status === 'resolved') t.resolvedAt = new Date();
  await t.save();
  await audit(req, { action: 'ticket.update', entityType: 'SupportTicket', entityId: t._id, summary: JSON.stringify(req.valid.body) });
  ok(res, t);
});

// ------------------------------------------------------------ notification management (announcements)
export const broadcast = asyncHandler(async (req, res) => {
  const { audience, title, message, userIds } = req.valid.body;
  const f = audience === 'users' ? { _id: { $in: userIds }, status: 'active' } : { status: 'active', ...(audience === 'all' ? { role: { $in: ['customer', 'vendor'] } } : { role: audience }) };
  const users = await User.find(f).select('_id').lean();
  if (!users.length) throw ApiError.unprocessable('No recipients match', 'NO_RECIPIENTS');
  const docs = await Notification.insertMany(users.map((u) => ({ userId: u._id, type: 'announcement', title, message, data: { by: req.user._id } })), { ordered: false });
  docs.forEach((d) => emitToUser(String(d.userId), 'notification', { id: d._id, type: 'announcement', title, message, createdAt: d.createdAt }));
  await audit(req, { action: 'notification.broadcast', entityType: 'Notification', summary: `${audience}: ${title}`, meta: { recipients: users.length } });
  created(res, { recipients: users.length });
});
export const sentAnnouncements = asyncHandler(async (req, res) => {
  const { page, limit } = req.valid.query;
  const items = await Notification.aggregate([{ $match: { type: 'announcement' } }, { $group: { _id: { title: '$title', message: '$message', by: '$data.by', minute: { $dateToString: { format: '%Y-%m-%dT%H:%M', date: '$createdAt' } } }, recipients: { $sum: 1 }, read: { $sum: { $cond: [{ $ne: ['$readAt', null] }, 1, 0] } }, at: { $max: '$createdAt' } } }, { $sort: { at: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }]);
  ok(res, items.map((i) => ({ title: i._id.title, message: i._id.message, recipients: i.recipients, read: i.read, sentAt: i.at })));
});
export { Settings };
