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
r.patch('/profile', validate({ body: v.vendorProfile }), c.updateProfile);
r.post('/profile/logo', ...uploadImage('image'), requireFiles, c.uploadLogo);
r.get('/kyc/status', c.kycStatus);
r.put('/kyc/details', validate({ body: v.kycDetails }), c.saveKycDetails);
r.post('/kyc/documents', ...uploadDocument('document'), requireFiles, c.addKycDocument);
r.delete('/kyc/documents/:id', validate({ params: idParam }), c.deleteKycDocument);
r.post('/kyc/submit', c.submitKyc);

r.get('/staff', ...vendorGuard, requireVendorOwner, validate({ query: pageQuery }), staff.listStaff);
r.post('/staff', ...vendorGuard, requireVendorOwner, validate({ body: v.staffCreate }), staff.createStaff);
r.patch('/staff/:id', ...vendorGuard, requireVendorOwner, validate({ params: idParam, body: v.staffUpdate }), staff.updateStaff);
r.delete('/staff/:id', ...vendorGuard, requireVendorOwner, validate({ params: idParam }), staff.removeStaff);
export default r;
