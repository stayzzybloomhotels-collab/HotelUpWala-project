import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../../middlewares/validate.js';
import { adminGuard } from '../../../middlewares/auth.js';
import { idParam, pageQuery, objectId } from '../../../validators/common.js';
import * as c from '../controllers/google.controller.js';

const feedId = z.string().trim().regex(/^[A-Za-z0-9_-]{1,80}$/, 'Use letters, numbers, - or _');
const settingsBody = z.object({
  enabled: z.boolean().optional(),
  hotelCenterAccountId: z.string().trim().regex(/^\d{0,20}$/, 'Digits only').optional(),
  partnerApproval: z.enum(['not_applied', 'pending', 'approved']).optional(),
  approvalReference: z.string().trim().max(200).optional(),
}).strict().refine((b) => b.partnerApproval !== 'approved' || b.approvalReference, { message: 'Enter the Google approval email / case reference', path: ['approvalReference'] });
const mappingBody = z.object({
  googleHotelId: feedId.optional(),
  googlePlaceId: z.string().trim().max(200).optional(),
  rooms: z.array(z.object({ roomId: objectId, googleRoomId: feedId, ratePlanId: feedId }).strict()).max(100).optional(),
}).strict();

const r = Router();
const guard = adminGuard('settings.manage');
const base = '/google-hotels';
r.get(`${base}/overview`, ...guard, c.overview);
r.patch(`${base}/settings`, ...guard, validate({ body: settingsBody }), c.updateSettings);
r.get(`${base}/properties`, ...guard, validate({ query: pageQuery.extend({ filter: z.enum(['all', 'mapped', 'unmapped', 'eligible', 'ineligible']).default('all') }) }), c.properties);
r.put(`${base}/properties/:id/mapping`, ...guard, validate({ params: idParam, body: mappingBody }), c.saveMapping);
r.delete(`${base}/properties/:id/mapping`, ...guard, validate({ params: idParam }), c.removeMapping);
r.get(`${base}/properties/:id/ari`, ...guard, validate({ params: idParam }), c.ari);
r.post(`${base}/dry-run`, ...guard, c.dryRun);
r.get(`${base}/logs`, ...guard, validate({ query: pageQuery.extend({ status: z.enum(['passed', 'failed']).optional() }) }), c.logs);
export default r;