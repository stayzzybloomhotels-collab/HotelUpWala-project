import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, paginated } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { Vendor, Hotel, User, Booking } from '../../../models/index.js';
import { escapeRegex } from '../../../utils/slug.js';
import { decrypt, maskTail } from '../../../utils/crypto.js';
import { privateAccess, deleteFile } from '../../../services/storageService.js';
import { notify } from '../../notifications/services/notification.service.js';
import { audit } from '../../audit/services/audit.service.js';
import { decisionEmail } from '../../../templates/email.js';
import { VENDOR_STATUS, KYC_STATUS } from '../../../constants/index.js';

const summary = (v) => ({ id: v._id, businessName: v.businessName, ownerName: v.ownerName, businessEmail: v.businessEmail, businessMobile: v.businessMobile, city: v.businessAddress?.city,
  approvalStatus: v.approvalStatus, kycStatus: v.kycStatus, kycSubmittedAt: v.kycSubmittedAt, commission: v.commission,
  profileChangePending: v.profileChangeRequests?.some((request) => request.status === 'pending') || false,
  bankChangePending: v.bankChangeRequests?.some((request) => request.status === 'pending') || false, createdAt: v.createdAt });

export const list = asyncHandler(async (req, res) => {
  const { page, limit, q, status, kycStatus } = req.valid.query;
  const filter = { ...(status && { approvalStatus: status }), ...(kycStatus && { kycStatus }) };
  if (q) { const rx = { $regex: escapeRegex(q), $options: 'i' }; filter.$or = [{ businessName: rx }, { ownerName: rx }, { businessEmail: rx }, { businessMobile: rx }]; }
  const [items, total] = await Promise.all([Vendor.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(), Vendor.countDocuments(filter)]);
  paginated(res, items.map(summary), { page, limit, total });
});

export const detail = asyncHandler(async (req, res) => {
  const v = await Vendor.findById(req.valid.params.id);
  if (!v) throw ApiError.notFound('Vendor not found');
  const [user, hotels, bookings] = await Promise.all([User.findById(v.userId).select('name email mobile status emailVerified mobileVerified lastLogin'), Hotel.countDocuments({ vendorId: v._id, deletedAt: null }), Booking.countDocuments({ vendorId: v._id })]);
  const o = v.toJSON();
  o.pan = o.pan ? { nameOnPan: o.pan.nameOnPan, panLast4: o.pan.last4 } : undefined;
  o.bank = o.bank ? { accountHolderName: o.bank.accountHolderName, accountNumberMasked: o.bank.accountLast4 ? `••••${o.bank.accountLast4}` : undefined, bankName: o.bank.bankName, branch: o.bank.branch } : undefined;
  ok(res, { vendor: o, owner: user, stats: { hotels, bookings } });
});

/** Short-lived access to one KYC document. Every access is audit-logged. */
export const kycDocument = asyncHandler(async (req, res) => {
  const v = await Vendor.findById(req.valid.params.id);
  const d = v?.kycDocuments.id(req.valid.params.docId);
  if (!d) throw ApiError.notFound('Document not found');
  await audit(req, { action: 'kyc.document.view', entityType: 'Vendor', entityId: v._id, summary: `Viewed ${d.type}` });
  const access = privateAccess(d);
  if (access.kind === 'url') return ok(res, { url: access.url, expiresInSeconds: access.expiresInSeconds, type: d.type, mimeType: d.mimeType });
  res.setHeader('Content-Type', d.mimeType); res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Disposition', `inline; filename="${d.type}"`);
  return res.sendFile(access.path);
});

/** Decrypted bank/PAN details: needs vendors.view_bank and is audit-logged. Used when recording payouts. */
export const bankDetails = asyncHandler(async (req, res) => {
  const v = await Vendor.findById(req.valid.params.id);
  if (!v?.bank?.accountNumberEnc) throw ApiError.notFound('No bank details on file');
  await audit(req, { action: 'vendor.bank.view', entityType: 'Vendor', entityId: v._id, summary: 'Viewed decrypted bank details' });
  ok(res, { accountHolderName: v.bank.accountHolderName, accountNumber: decrypt(v.bank.accountNumberEnc), ifsc: decrypt(v.bank.ifscEnc), bankName: v.bank.bankName, branch: v.bank.branch, upiId: v.bank.upiId, pan: v.pan?.numberEnc ? maskTail(decrypt(v.pan.numberEnc), 4) : undefined });
});

export const reviewKyc = asyncHandler(async (req, res) => {
  const v = await Vendor.findById(req.valid.params.id);
  if (!v) throw ApiError.notFound('Vendor not found');
  if (v.kycStatus !== KYC_STATUS.SUBMITTED) throw ApiError.conflict('No submitted KYC to review', 'INVALID_STATE');
  const { status, remarks, documents } = req.valid.body;
  for (const d of documents || []) { const doc = v.kycDocuments.id(d.id); if (doc) { doc.status = d.status; doc.remarks = d.remarks; } }
  v.kycStatus = status; v.kycRemarks = remarks; v.kycReviewedAt = new Date();
  if (status === KYC_STATUS.REJECTED) { v.approvalStatus = VENDOR_STATUS.REJECTED; v.rejectionReason = remarks || 'KYC rejected'; }
  else v.kycDocuments.forEach((d) => { if (d.status === 'pending') d.status = 'verified'; });
  await v.save();
  await audit(req, { action: `kyc.${status}`, entityType: 'Vendor', entityId: v._id, summary: remarks });
  await notify(v.userId, { type: 'kyc_reviewed', title: `KYC ${status}`, message: remarks || `Your KYC was ${status}.`, data: { vendorId: v._id }, email: (u) => decisionEmail({ name: u.name, subject: `KYC ${status}`, message: remarks || `Your KYC was ${status}.` }) });
  ok(res, summary(v));
});

async function setHotelsVisible(vendor, visible) { await Hotel.updateMany({ vendorId: vendor._id }, { $set: { vendorActive: visible } }); }

async function decide(req, res, { to, allowedFrom, apply, msg, action, after }) {
  const v = await Vendor.findById(req.valid.params.id);
  if (!v) throw ApiError.notFound('Vendor not found');
  if (!allowedFrom.includes(v.approvalStatus)) throw ApiError.conflict(`Cannot ${action} a vendor that is ${v.approvalStatus}`, 'INVALID_STATE');
  const before = v.approvalStatus;
  v.approvalStatus = to; apply?.(v, req.valid.body || {});
  await v.save();
  await audit(req, { action: `vendor.${action}`, entityType: 'Vendor', entityId: v._id, before: { approvalStatus: before }, after: { approvalStatus: to }, summary: req.valid.body?.reason });
  if (after) await after(v);
  const message = msg(v, req.valid.body || {});
  await notify(v.userId, { type: `vendor_${action}`, title: `Vendor account ${to}`, message, data: { vendorId: v._id }, email: (u) => decisionEmail({ name: u.name, subject: `Your HotelUpWala vendor account was ${to}`, message }) });
  ok(res, summary(v));
}

export const approve = asyncHandler(async (req, res) => {
  const v0 = await Vendor.findById(req.valid.params.id);
  if (!v0) throw ApiError.notFound('Vendor not found');
  if (v0.kycStatus !== KYC_STATUS.VERIFIED && !req.valid.body?.verifyKyc) throw ApiError.unprocessable('KYC must be verified first (or pass verifyKyc: true to verify and approve together)', 'KYC_NOT_VERIFIED');
  await decide(req, res, {
    to: VENDOR_STATUS.APPROVED, allowedFrom: [VENDOR_STATUS.PENDING, VENDOR_STATUS.UNDER_REVIEW, VENDOR_STATUS.REJECTED], action: 'approve',
    after: (v) => setHotelsVisible(v, true),
    apply: (v) => { v.kycStatus = KYC_STATUS.VERIFIED; v.approvedBy = req.user._id; v.approvedAt = new Date(); v.rejectionReason = undefined; v.suspensionReason = undefined; },
    msg: () => 'Congratulations! Your vendor account is approved. You can now list properties.',
  });
});
export const reject = asyncHandler(async (req, res) => decide(req, res, {
  to: VENDOR_STATUS.REJECTED, allowedFrom: [VENDOR_STATUS.PENDING, VENDOR_STATUS.UNDER_REVIEW], action: 'reject',
  apply: (v, b) => { v.rejectionReason = b.reason; v.kycStatus = KYC_STATUS.REJECTED; v.kycRemarks = b.reason; }, msg: (v, b) => `Your application was not approved: ${b.reason}`,
}));
// Listings leave search immediately on suspension (existing bookings are untouched) and return on reactivation.
export const suspend = asyncHandler(async (req, res) => decide(req, res, {
  to: VENDOR_STATUS.SUSPENDED, allowedFrom: [VENDOR_STATUS.APPROVED], action: 'suspend',
  apply: (v, b) => { v.suspensionReason = b.reason; }, after: (v) => setHotelsVisible(v, false), msg: (v, b) => `Your vendor account was suspended: ${b.reason}`,
}));
export const reactivate = asyncHandler(async (req, res) => decide(req, res, {
  to: VENDOR_STATUS.APPROVED, allowedFrom: [VENDOR_STATUS.SUSPENDED], action: 'reactivate',
  apply: (v) => { v.suspensionReason = undefined; }, after: (v) => setHotelsVisible(v, true), msg: () => 'Your vendor account has been reactivated.',
}));
export const setCommission = asyncHandler(async (req, res) => {
  const v = await Vendor.findById(req.valid.params.id);
  if (!v) throw ApiError.notFound('Vendor not found');
  const before = v.commission?.toObject?.() || v.commission;
  const { mode, percent } = req.valid.body;
  v.commission = { mode, percent: mode === 'custom' ? percent : undefined, setBy: req.user._id, setAt: new Date() };
  await v.save();
  await audit(req, { action: 'vendor.commission.set', entityType: 'Vendor', entityId: v._id, before, after: v.commission, summary: `Commission ${mode} ${percent ?? ''}` });
  ok(res, summary(v)); // applies to FUTURE bookings only; existing bookings keep their commission snapshot
});

export const decideProfileChange = asyncHandler(async (req, res) => {
  const v = await Vendor.findById(req.valid.params.id);
  if (!v) throw ApiError.notFound('Vendor not found');
  const request = v.profileChangeRequests.id(req.valid.params.requestId);
  if (!request) throw ApiError.notFound('Business profile change request not found');
  if (request.status !== 'pending') throw ApiError.conflict('This profile change request has already been reviewed', 'INVALID_STATE');
  const accepted = req.valid.params.decision === 'approve';
  if (!accepted && !req.valid.body.reason) throw ApiError.badRequest('A reason is required when rejecting changes', 'REASON_REQUIRED');
  const before = {};
  const after = {};
  if (accepted) {
    for (const [key, value] of Object.entries(request.changes || {})) {
      before[key] = v[key];
      if (key === 'businessAddress') v.businessAddress = { ...(v.businessAddress?.toObject?.() || {}), ...value };
      else v[key] = value;
      after[key] = v[key];
    }
  }
  request.status = accepted ? 'approved' : 'rejected';
  request.reviewedAt = new Date();
  request.reviewedBy = req.user._id;
  request.rejectionReason = accepted ? undefined : req.valid.body.reason;
  await v.save();
  await audit(req, { action: `vendor.profile_change.${request.status}`, entityType: 'Vendor', entityId: v._id, before, after, summary: request.rejectionReason });
  await notify(v.userId, {
    type: `vendor_profile_change_${request.status}`,
    title: `Business profile changes ${request.status}`,
    message: accepted ? 'Your requested business profile changes were approved.' : `Your requested business profile changes were rejected: ${request.rejectionReason}`,
    data: { vendorId: v._id },
  });
  ok(res, summary(v));
});

export const listBankChangeRequests = asyncHandler(async (_req, res) => {
  const vendors = await Vendor.find({ 'bankChangeRequests.status': 'pending' }).select('businessName bank bankChangeRequests').lean();
  const items = vendors.flatMap((vendor) => (vendor.bankChangeRequests || [])
    .filter((request) => request.status === 'pending')
    .map((request) => ({
      vendorId: vendor._id,
      businessName: vendor.businessName,
      requestId: request._id,
      submittedAt: request.submittedAt,
      oldBank: vendor.bank ? {
        accountHolderName: vendor.bank.accountHolderName,
        accountNumberMasked: vendor.bank.accountLast4 ? `••••${vendor.bank.accountLast4}` : undefined,
        bankName: vendor.bank.bankName,
      } : undefined,
      newBank: {
        accountHolderName: request.changes?.accountHolderName,
        accountNumberMasked: request.changes?.accountLast4 ? `••••${request.changes.accountLast4}` : undefined,
        bankName: request.changes?.bankName,
        branch: request.changes?.branch,
        ifscLast4: request.changes?.ifscLast4,
        upiId: request.changes?.upiId,
      },
      proofName: request.proof?.originalName,
    })));
  ok(res, items);
});

export const bankChangeProof = asyncHandler(async (req, res) => {
  const vendor = await Vendor.findById(req.valid.params.id);
  const request = vendor?.bankChangeRequests.id(req.valid.params.requestId);
  if (!request?.proof) throw ApiError.notFound('Bank change proof not found');
  await audit(req, { action: 'vendor.bank_change.proof.view', entityType: 'Vendor', entityId: vendor._id, summary: 'Viewed bank change proof', meta: { requestId: request._id } });
  const access = privateAccess(request.proof);
  if (access.kind === 'url') return ok(res, { url: access.url, expiresInSeconds: access.expiresInSeconds, mimeType: request.proof.mimeType });
  res.setHeader('Content-Type', request.proof.mimeType);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Disposition', `inline; filename="${request.proof.originalName || 'bank-proof'}"`);
  return res.sendFile(access.path);
});

export const decideBankChange = asyncHandler(async (req, res) => {
  const vendor = await Vendor.findById(req.valid.params.id);
  if (!vendor) throw ApiError.notFound('Vendor not found');
  const request = vendor.bankChangeRequests.id(req.valid.params.requestId);
  if (!request) throw ApiError.notFound('Bank change request not found');
  if (request.status !== 'pending') throw ApiError.conflict('This bank change request has already been reviewed', 'INVALID_STATE');
  const accepted = req.valid.params.decision === 'approve';
  const reason = req.valid.body?.reason;
  if (!accepted && !reason) throw ApiError.badRequest('A reason is required when rejecting bank changes', 'REASON_REQUIRED');
  if (accepted) {
    const changes = request.changes;
    vendor.bank = {
      accountHolderName: changes.accountHolderName,
      accountNumberEnc: changes.accountNumberEnc,
      accountLast4: changes.accountLast4,
      ifscEnc: changes.ifscEnc,
      bankName: changes.bankName,
      branch: changes.branch,
      upiId: changes.upiId,
    };
  }
  request.status = accepted ? 'approved' : 'rejected';
  request.reviewedAt = new Date();
  request.reviewedBy = req.user._id;
  request.rejectionReason = accepted ? undefined : reason;
  await vendor.save();
  if (!accepted && request.proof?.publicId) {
    await deleteFile({ storage: request.proof.storage, publicId: request.proof.publicId, resourceType: request.proof.mimeType === 'application/pdf' ? 'raw' : 'image' });
  }
  await audit(req, {
    action: `vendor.bank_change.${request.status}`,
    entityType: 'Vendor',
    entityId: vendor._id,
    after: { requestId: request._id, status: request.status },
    summary: request.rejectionReason,
  });
  await notify(vendor.userId, {
    type: `vendor_bank_change_${request.status}`,
    title: `Bank account change ${request.status}`,
    message: accepted ? 'Your new bank account was verified and is now active.' : `Your bank account change was rejected: ${reason}`,
    data: { vendorId: vendor._id, requestId: request._id },
  });
  ok(res, { vendorId: vendor._id, requestId: request._id, status: request.status });
});
