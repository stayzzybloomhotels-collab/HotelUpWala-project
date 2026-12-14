import { z } from 'zod';
import * as c from '../../../validators/common.js';

export const providerCreate = z.object({
  code: z.string().trim().toUpperCase().min(2).max(40),
  name: z.string().trim().min(2).max(120),
  baseUrl: z.string().trim().url().max(500).optional(),
  authMode: z.enum(['none', 'api_key', 'oauth2']).default('api_key'),
  apiKey: z.string().trim().max(500).optional(),
  apiSecret: z.string().trim().max(500).optional(),
  webhookSecret: z.string().trim().max(500).optional(),
  enabled: z.boolean().optional(),
}).strict();

export const providerUpdate = providerCreate.partial().omit({ code: true }).strict();

export const connectionReview = z.object({
  status: z.enum(['connected', 'rejected', 'suspended']),
  reviewNote: z.string().trim().max(500).optional(),
}).strict();

export const connectionRequest = z.object({
  providerId: c.objectId,
  hotelId: c.objectId,
}).strict();
