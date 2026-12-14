import { Router } from 'express';
import { validate } from '../../../middlewares/validate.js';
import { adminGuard } from '../../../middlewares/auth.js';
import * as c from '../controllers/ota.controller.js';
import * as v from '../validators/ota.validator.js';
import { idParam, pageQuery } from '../../../validators/common.js';

const r = Router();
r.get('/ota/providers', ...adminGuard('settings.manage'), validate({ query: pageQuery }), c.listProviders);
r.post('/ota/providers', ...adminGuard('settings.manage'), validate({ body: v.providerCreate }), c.createProvider);
r.patch('/ota/providers/:id', ...adminGuard('settings.manage'), validate({ params: idParam, body: v.providerUpdate }), c.updateProvider);
r.get('/ota/connections', ...adminGuard('settings.manage'), validate({ query: pageQuery }), c.listConnections);
r.patch('/ota/connections/:id', ...adminGuard('settings.manage'), validate({ params: idParam, body: v.connectionReview }), c.reviewConnection);
export default r;
