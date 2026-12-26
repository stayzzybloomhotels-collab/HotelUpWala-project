import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import env from '../../config/env.js';
import { validate } from '../../middlewares/validate.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { ok } from '../../utils/response.js';
import { chat } from './chat.service.js';

const body = z.object({
  message: z.string().trim().min(1).max(500),
  history: z.array(z.object({
    role: z.enum(['user', 'model']),
    text: z.string().min(1).max(2000),
  })).max(10).default([]),
});

// Every message costs AI quota, so this is much stricter than the global limiter.
const chatLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: () => env.isTest,
  handler: (_req, res) => res.status(429).json({ success: false, error: { code: 'CHAT_RATE_LIMITED', message: 'Too many messages. Please try again after some time.' } }),
});

const r = Router();
r.post('/', chatLimiter, validate({ body }), asyncHandler(async (req, res) => ok(res, await chat(req.valid.body))));
export default r;