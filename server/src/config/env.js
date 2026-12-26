import 'dotenv/config';
import crypto from 'node:crypto';
import { z } from 'zod';

const bool = (d) => z.preprocess((v) => (v === undefined || v === '' ? d : String(v).toLowerCase() === 'true'), z.boolean());

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  VENDOR_CLIENT_URL: z.string().default(''),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  ACCESS_TOKEN_EXPIRY: z.string().default('15m'),
  REFRESH_TOKEN_EXPIRY: z.string().default('7d'),
  COOKIE_SECRET: z.string().optional(),
  ENCRYPTION_KEY: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  PAYMENT_PROVIDER: z.enum(['razorpay', 'mock']).default('razorpay'),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  CHAT_API_KEY: z.string().trim().optional(), // AI chat assistant (OpenAI-compatible provider)
  CHAT_API_URL: z.string().trim().default('https://api.groq.com/openai/v1/chat/completions'),
  CHAT_MODEL: z.string().trim().default('openai/gpt-oss-20b'),
  SUPPORT_EMAIL: z.string().trim().email().default('support@hotelupwala.com'), // receives website enquiries
  BREVO_API_KEY: z.string().trim().optional(), // HTTPS email API; takes priority over SMTP
  EMAIL_HOST: z.string().optional(),
  EMAIL_PORT: z.coerce.number().default(587),
  EMAIL_USER: z.string().optional(),
  EMAIL_PASSWORD: z.string().optional(),
  EMAIL_FROM: z.string().default('HotelUpWala <no-reply@hotelupwala.local>'),
  SMS_PROVIDER: z.enum(['console', 'msg91']).default('console'),
  SMS_ENABLED: z.preprocess(
    (v) => (v === undefined || v === '' ? 'true' : String(v).toLowerCase()),
    z.enum(['true', 'false']).transform((v) => v === 'true'),
  ),
  MSG91_AUTH_KEY: z.string().optional(),
  MSG91_TEMPLATE_ID: z.string().optional(),
  ENABLE_JOBS: bool(true),
  GOOGLE_HOTELS_PARTNER_KEY: z.string().optional(),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error', 'silent']).default('info'),
});

// Empty strings in .env (e.g. "CLOUDINARY_API_KEY=") are treated as "not set".
const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
const parsed = schema.safeParse(raw);
if (!parsed.success) {
  console.error('Invalid environment configuration:\n', parsed.error.issues.map((i) => ` - ${i.path.join('.')}: ${i.message}`).join('\n'));
  process.exit(1);
}
const env = { ...parsed.data };
const isProd = env.NODE_ENV === 'production';

// Secrets: mandatory in production, ephemeral random values elsewhere (sessions then reset on restart).
const must = (name, minLen = 32) => {
  if (env[name] && env[name].length >= minLen) return;
  if (isProd) {
    console.error(`FATAL: ${name} must be set (min ${minLen} chars) in production.`);
    process.exit(1);
  }
  env[name] = crypto.randomBytes(48).toString('hex');
  if (env.NODE_ENV !== 'test') console.warn(`[env] ${name} not set - using an ephemeral development secret.`);
};
['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET', 'COOKIE_SECRET'].forEach((n) => must(n));
if (!env.ENCRYPTION_KEY || !/^[0-9a-fA-F]{64}$/.test(env.ENCRYPTION_KEY)) {
  if (isProd) {
    console.error('FATAL: ENCRYPTION_KEY must be 64 hex characters (32 bytes) in production.');
    process.exit(1);
  }
  env.ENCRYPTION_KEY = crypto.createHash('sha256').update(env.JWT_ACCESS_SECRET + ':enc').digest('hex');
}
if (isProd && env.PAYMENT_PROVIDER === 'mock') {
  console.error('FATAL: PAYMENT_PROVIDER=mock is not allowed in production.');
  process.exit(1);
}
if (isProd && env.PAYMENT_PROVIDER === 'razorpay') {
  if (!env.RAZORPAY_KEY_ID?.trim() || !env.RAZORPAY_KEY_SECRET?.trim()) {
    console.error('FATAL: RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are required in production.');
    process.exit(1);
  }
  if (!env.RAZORPAY_WEBHOOK_SECRET?.trim()) {
    console.error('FATAL: RAZORPAY_WEBHOOK_SECRET is required in production.');
    process.exit(1);
  }
  if (!/^rzp_live_[A-Za-z0-9]+$/.test(env.RAZORPAY_KEY_ID)) {
    console.error('FATAL: Production Razorpay key must be a live key (rzp_live_*).');
    process.exit(1);
  }
}
if (isProd && env.SMS_ENABLED && env.SMS_PROVIDER !== 'msg91') {
  console.error('FATAL: SMS_PROVIDER=console is not allowed in production (OTPs would only be logged).');
  process.exit(1);
}
if (isProd && env.SMS_ENABLED && (!env.MSG91_AUTH_KEY?.trim() || !env.MSG91_TEMPLATE_ID?.trim())) {
  console.error('FATAL: MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required when SMS_ENABLED=true in production.');
  process.exit(1);
}

env.isProd = isProd;
env.isTest = env.NODE_ENV === 'test';
const parseOrigins = (origins) => origins.split(',').map((origin) => origin.trim()).filter(Boolean);
env.customerClientOrigins = parseOrigins(env.CLIENT_URL);
env.vendorClientOrigins = parseOrigins(env.VENDOR_CLIENT_URL);
if (env.vendorClientOrigins.includes('https://upwalaextranet.com')) {
  env.vendorClientOrigins.push('https://www.upwalaextranet.com');
}
env.vendorClientOrigins = [...new Set(env.vendorClientOrigins)];
if (env.NODE_ENV === 'development' && !env.vendorClientOrigins.length) {
  env.vendorClientOrigins.push('http://localhost:5174');
}
env.clientOrigins = [...new Set([
  'https://www.hotelupwala.com',
  'https://hotelupwala.com',
  'https://upwalaextranet.com',
  'https://www.upwalaextranet.com',
  'http://localhost:5173',
  'http://localhost:5174',
  ...env.customerClientOrigins,
  ...env.vendorClientOrigins,
])];
env.cloudinaryConfigured = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
env.razorpayConfigured = Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);

export default Object.freeze(env);