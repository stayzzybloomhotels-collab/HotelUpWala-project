import { Router } from 'express';
import { validate } from '../../../middlewares/validate.js';
import { vendorGuard, requireVendorOwner } from '../../../middlewares/auth.js';
import { uploadImage, uploadDocument, requireFiles } from '../../../middlewares/upload.js';
import * as c from '../controllers/vendorProfile.controller.js';
import * as v from '../validators/profile.validator.js';
import * as staff from '../controllers/vendorStaff.controller.js';
import { idParam, pageQuery } from '../../../validators/common.js';

const r = Router();
r.use(...vendorGuard); // authenticated + role vendor + req.vendor from the token (never from input)
r.get('/profile', c.getProfile);
r.patch('/profile', requireVendorOwner, validate({ body: v.vendorProfile }), c.updateProfile);
r.post('/profile/logo', requireVendorOwner, ...uploadImage('image'), requireFiles, c.uploadLogo);
r.get('/kyc/status', c.kycStatus);
r.put('/kyc/details', requireVendorOwner, validate({ body: v.kycDetails }), c.saveKycDetails);
r.post('/kyc/documents', requireVendorOwner, ...uploadDocument('document'), requireFiles, c.addKycDocument);
r.delete('/kyc/documents/:id', requireVendorOwner, validate({ params: idParam }), c.deleteKycDocument);
r.post('/kyc/submit', requireVendorOwner, c.submitKyc);
r.post('/bank-change-requests', requireVendorOwner, ...uploadDocument('proof'), requireFiles, validate({ body: v.bankChangeRequest }), c.requestBankChange);
r.delete('/bank-change-requests/:requestId', requireVendorOwner, validate({ params: v.bankChangeRequestParams }), c.withdrawBankChange);

r.get('/staff', ...vendorGuard, requireVendorOwner, validate({ query: pageQuery }), staff.listStaff);
r.post('/staff', ...vendorGuard, requireVendorOwner, validate({ body: v.staffCreate }), staff.createStaff);
r.patch('/staff/:id', ...vendorGuard, requireVendorOwner, validate({ params: idParam, body: v.staffUpdate }), staff.updateStaff);
r.delete('/staff/:id', ...vendorGuard, requireVendorOwner, validate({ params: idParam }), staff.removeStaff);
export default r;
