import { Router } from 'express';
import { validate } from '../../../middlewares/validate.js';
import { adminGuard } from '../../../middlewares/auth.js';
import * as c from '../controllers/vendor.controller.js';
import * as v from '../validators/admin.validator.js';
import { idParam } from '../../../validators/common.js';

const r = Router();
r.get('/', ...adminGuard('vendors.view'), validate({ query: v.vendorList }), c.list);
r.get('/:id', ...adminGuard('vendors.view'), validate({ params: idParam }), c.detail);
r.get('/:id/kyc/documents/:docId', ...adminGuard('vendors.view_kyc'), validate({ params: v.docParams }), c.kycDocument);
r.get('/:id/bank', ...adminGuard('vendors.view_bank'), validate({ params: idParam }), c.bankDetails);
r.get('/bank-change-requests', ...adminGuard('vendors.manage'), c.listBankChangeRequests);
r.get('/:id/bank-change-requests/:requestId/proof', ...adminGuard('vendors.view_kyc'), validate({ params: v.profileChangeParams }), c.bankChangeProof);
r.post('/:id/bank-change-requests/:requestId/:decision', ...adminGuard('vendors.manage'), validate({
  params: v.profileChangeDecisionParams,
  body: v.profileChangeDecisionBody.optional(),
}), c.decideBankChange);
r.patch('/:id/kyc', ...adminGuard('vendors.manage'), validate({ params: idParam, body: v.kycReviewBody }), c.reviewKyc);
r.post('/:id/approve', ...adminGuard('vendors.manage'), validate({ params: idParam, body: v.approveVendorBody }), c.approve);
r.post('/:id/reject', ...adminGuard('vendors.manage'), validate({ params: idParam, body: v.reasonBody }), c.reject);
r.post('/:id/suspend', ...adminGuard('vendors.manage'), validate({ params: idParam, body: v.reasonBody }), c.suspend);
r.post('/:id/reactivate', ...adminGuard('vendors.manage'), validate({ params: idParam }), c.reactivate);
r.patch('/:id/commission', ...adminGuard('finance.commission'), validate({ params: idParam, body: v.commissionBody }), c.setCommission);
r.post('/:id/profile-change-requests/:requestId/:decision', ...adminGuard('vendors.manage'), validate({
  params: v.profileChangeDecisionParams,
  body: v.profileChangeDecisionBody.optional(),
}), c.decideProfileChange);
export default r;
