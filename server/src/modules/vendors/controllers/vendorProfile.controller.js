import { asyncHandler } from '../../../utils/asyncHandler.js';
import { ok, created } from '../../../utils/response.js';
import ApiError from '../../../utils/ApiError.js';
import { Vendor } from '../../../models/index.js';
import { encrypt } from '../../../utils/crypto.js';
import { saveFile, deleteFile } from '../../../services/storageService.js';
import { KYC_STATUS, VENDOR_STATUS, KYC_DOC_TYPES } from '../../../constants/index.js';
import { notifyAdmins } from '../../notifications/services/notification.service.js';

/** Vendor-facing serialisation: bank/PAN are masked, document URLs/ids are never exposed. */
export const vendorView = (v) => {
  const o = v.toJSON();
  o.pan = o.pan ? { nameOnPan: o.pan.nameOnPan, panLast4: o.pan.last4 } : undefined;
  o.bank = o.bank ? { accountHolderName: o.bank.accountHolderName, accountNumberMasked: o.bank.accountLast4 ? `••••${o.bank.accountLast4}` : undefined, bankName: o.bank.bankName, branch: o.bank.branch, upiId: o.bank.upiId } : undefined;
  return o;
};

export const getProfile = asyncHandler(async (req, res) => ok(res, vendorView(req.vendor)));

export const updateProfile = asyncHandler(async (req, res) => {
  const b = req.valid.body;
  const v = req.vendor;
  const sensitive = {};
  for (const key of ['ownerName', 'businessMobile', 'businessEmail', 'businessAddress']) {
    if (b[key] !== undefined) sensitive[key] = b[key];
  }
  if ([VENDOR_STATUS.APPROVED, VENDOR_STATUS.SUSPENDED].includes(v.approvalStatus) && Object.keys(sensitive).length) {
    if (v.profileChangeRequests.some((request) => request.status === 'pending')) {
      throw ApiError.conflict('There is already a business profile change awaiting admin review', 'CHANGE_REQUEST_PENDING');
    }
    v.profileChangeRequests.push({ changes: sensitive, submittedBy: req.user._id });
  } else {
    for (const key of Object.keys(sensitive)) {
      if (key === 'businessAddress') v.businessAddress = { ...(v.businessAddress?.toObject?.() || {}), ...b.businessAddress };
      else v[key] = b[key];
    }
  }
  if (b.about !== undefined) v.about = b.about;
  await v.save();
  ok(res, vendorView(v));
});

export const uploadLogo = asyncHandler(async (req, res) => {
  const f = req.file;
  const saved = await saveFile({ buffer: f.buffer, mimetype: f.mimetype, originalName: f.originalname, folder: 'vendor-logos', visibility: 'public' });
  const old = req.vendor.logo;
  req.vendor.logo = { url: saved.url, publicId: saved.publicId };
  await req.vendor.save();
  if (old?.publicId) await deleteFile({ storage: saved.storage, publicId: old.publicId });
  ok(res, { logo: req.vendor.logo });
});

const editableKyc = (v) => [KYC_STATUS.NOT_SUBMITTED, KYC_STATUS.REJECTED].includes(v.kycStatus);

export const saveKycDetails = asyncHandler(async (req, res) => {
  const v = req.vendor;
  if (!editableKyc(v)) throw ApiError.conflict('KYC details cannot be edited while under review or after verification. Contact support.', 'KYC_LOCKED');
  const { GSTIN, pan, bank } = req.valid.body;
  if (GSTIN !== undefined) v.GSTIN = GSTIN;
  if (pan) v.pan = { nameOnPan: pan.nameOnPan, numberEnc: encrypt(pan.number), last4: pan.number.slice(-4) };
  if (bank) v.bank = { accountHolderName: bank.accountHolderName, accountNumberEnc: encrypt(bank.accountNumber), ifscEnc: encrypt(bank.ifsc), accountLast4: bank.accountNumber.slice(-4), bankName: bank.bankName, branch: bank.branch, upiId: bank.upiId };
  await v.save();
  ok(res, vendorView(v));
});

export const addKycDocument = asyncHandler(async (req, res) => {
  const v = req.vendor;
  if (!editableKyc(v)) throw ApiError.conflict('Documents cannot be changed while under review or after verification', 'KYC_LOCKED');
  const type = req.body?.type;
  if (!KYC_DOC_TYPES.includes(type)) throw ApiError.badRequest(`type must be one of: ${KYC_DOC_TYPES.join(', ')}`, 'INVALID_DOC_TYPE');
  if (v.kycDocuments.length >= 12) throw ApiError.badRequest('Document limit reached', 'TOO_MANY_DOCS');
  const f = req.file;
  const saved = await saveFile({ buffer: f.buffer, mimetype: f.mimetype, originalName: f.originalname, folder: `kyc/${v._id}`, visibility: 'private' });
  const prev = v.kycDocuments.find((d) => d.type === type && type !== 'other');
  if (prev) { await deleteFile({ storage: prev.storage, publicId: prev.publicId, resourceType: prev.mimeType === 'application/pdf' ? 'raw' : 'image' }); prev.deleteOne(); }
  v.kycDocuments.push({ type, storage: saved.storage, url: saved.url, publicId: saved.publicId, originalName: f.originalname.slice(0, 120), mimeType: f.mimetype, size: f.size });
  await v.save();
  created(res, vendorView(v).kycDocuments);
});

export const deleteKycDocument = asyncHandler(async (req, res) => {
  const v = req.vendor;
  if (!editableKyc(v)) throw ApiError.conflict('Documents cannot be changed while under review or after verification', 'KYC_LOCKED');
  const d = v.kycDocuments.id(req.valid.params.id);
  if (!d) throw ApiError.notFound('Document not found');
  await deleteFile({ storage: d.storage, publicId: d.publicId, resourceType: d.mimeType === 'application/pdf' ? 'raw' : 'image' });
  d.deleteOne(); await v.save();
  ok(res, { deleted: true });
});

export const submitKyc = asyncHandler(async (req, res) => {
  const v = req.vendor;
  if (!editableKyc(v)) throw ApiError.conflict('KYC already submitted', 'KYC_ALREADY_SUBMITTED');
  const missing = [];
  if (!v.pan?.numberEnc) missing.push('PAN details');
  if (!v.bank?.accountNumberEnc) missing.push('bank details');
  const types = new Set(v.kycDocuments.map((d) => d.type));
  for (const t of ['pan_card', 'address_proof', 'cancelled_cheque']) if (!types.has(t)) missing.push(`document: ${t}`);
  if (v.GSTIN && !types.has('gst_certificate')) missing.push('document: gst_certificate');
  if (missing.length) throw ApiError.unprocessable('KYC is incomplete', 'KYC_INCOMPLETE', { missing });
  v.kycStatus = KYC_STATUS.SUBMITTED; v.kycSubmittedAt = new Date(); v.kycRemarks = undefined;
  v.kycDocuments.forEach((d) => { d.status = 'pending'; });
  if ([VENDOR_STATUS.PENDING, VENDOR_STATUS.REJECTED].includes(v.approvalStatus)) { v.approvalStatus = VENDOR_STATUS.UNDER_REVIEW; v.rejectionReason = undefined; }
  await v.save();
  await notifyAdmins({ type: 'vendor_kyc_submitted', title: 'New vendor KYC submitted', message: `${v.businessName} submitted KYC for review`, data: { vendorId: v._id } });
  ok(res, { kycStatus: v.kycStatus, approvalStatus: v.approvalStatus });
});

export const requestBankChange = asyncHandler(async (req, res) => {
  const v = req.vendor;
  if (v.approvalStatus !== VENDOR_STATUS.APPROVED || v.kycStatus !== KYC_STATUS.VERIFIED) {
    throw ApiError.conflict('Bank changes require an approved vendor with verified KYC', 'BANK_CHANGE_LOCKED');
  }
  if (v.bankChangeRequests.some((request) => request.status === 'pending')) {
    throw ApiError.conflict('A bank account change is already awaiting review', 'CHANGE_REQUEST_PENDING');
  }
  const b = req.valid.body;
  const file = req.file;
  const proof = await saveFile({
    buffer: file.buffer,
    mimetype: file.mimetype,
    originalName: file.originalname,
    folder: `bank-change-proof/${v._id}`,
    visibility: 'private',
  });
  const request = v.bankChangeRequests.create({
    changes: {
      accountHolderName: b.accountHolderName,
      accountNumberEnc: encrypt(b.accountNumber),
      accountLast4: b.accountNumber.slice(-4),
      ifscEnc: encrypt(b.ifsc),
      ifscLast4: b.ifsc.slice(-4),
      bankName: b.bankName,
      branch: b.branch,
      upiId: b.upiId,
    },
    proof: {
      storage: proof.storage,
      url: proof.url,
      publicId: proof.publicId,
      originalName: file.originalname.slice(0, 120),
      mimeType: file.mimetype,
      size: file.size,
    },
    submittedBy: req.user._id,
  });
  v.bankChangeRequests.push(request);
  await v.save();
  await notifyAdmins({
    type: 'vendor_bank_change_submitted',
    title: 'Vendor bank change awaiting review',
    message: `${v.businessName} submitted a bank account change request`,
    data: { vendorId: v._id, requestId: request._id },
  });
  created(res, { id: request._id, status: request.status, submittedAt: request.submittedAt });
});

export const withdrawBankChange = asyncHandler(async (req, res) => {
  const request = req.vendor.bankChangeRequests.id(req.valid.params.requestId);
  if (!request) throw ApiError.notFound('Bank change request not found', 'CHANGE_REQUEST_NOT_FOUND');
  if (request.status !== 'pending') throw ApiError.conflict('Only pending bank change requests can be withdrawn', 'INVALID_STATE');
  request.status = 'withdrawn';
  await req.vendor.save();
  if (request.proof?.publicId) {
    await deleteFile({ storage: request.proof.storage, publicId: request.proof.publicId, resourceType: request.proof.mimeType === 'application/pdf' ? 'raw' : 'image' });
  }
  ok(res, { id: request._id, status: request.status });
});

export const kycStatus = asyncHandler(async (req, res) => {
  const v = req.vendor;
  ok(res, {
    approvalStatus: v.approvalStatus, kycStatus: v.kycStatus, kycRemarks: v.kycRemarks, rejectionReason: v.rejectionReason, kycSubmittedAt: v.kycSubmittedAt, kycReviewedAt: v.kycReviewedAt,
    hasPan: Boolean(v.pan?.numberEnc), hasBank: Boolean(v.bank?.accountNumberEnc), gstin: v.GSTIN,
    documents: v.kycDocuments.map((d) => ({ _id: d._id, type: d.type, status: d.status, remarks: d.remarks, originalName: d.originalName, uploadedAt: d.uploadedAt })),
    bankChangeRequests: v.bankChangeRequests.map((request) => ({
      _id: request._id,
      status: request.status,
      submittedAt: request.submittedAt,
      rejectionReason: request.rejectionReason,
      newBank: {
        accountHolderName: request.changes?.accountHolderName,
        accountNumberMasked: request.changes?.accountLast4 ? `••••${request.changes.accountLast4}` : undefined,
        bankName: request.changes?.bankName,
        ifscLast4: request.changes?.ifscLast4,
      },
    })),
  });
});
