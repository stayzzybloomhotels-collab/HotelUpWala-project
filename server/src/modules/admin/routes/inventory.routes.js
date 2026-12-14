import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../../middlewares/validate.js';
import { adminGuard } from '../../../middlewares/auth.js';
import { objectId, pageQuery, searchText } from '../../../validators/common.js';
import * as c from '../controllers/inventory.controller.js';

const overviewQuery = pageQuery.extend({
  days: z.coerce.number().int().min(1).max(90).default(30),
  q: searchText.optional(),
  status: z.enum(['issues']).optional(),
  hotelId: objectId.optional(),
}).strict();

const r = Router();
r.get('/inventory/overview', ...adminGuard('hotels.view'), validate({ query: overviewQuery }), c.overview);
export default r;