import nodemailer from 'nodemailer';
import env from '../config/env.js';
import logger from '../config/logger.js';

export function smtpTransportOptions({ host = env.EMAIL_HOST, port = env.EMAIL_PORT, user = env.EMAIL_USER, password = env.EMAIL_PASSWORD } = {}) {
  return {
    host,
    port,
    secure: port === 465,
    requireTLS: port === 587,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
    tls: { minVersion: 'TLSv1.2' },
    auth: user ? { user, pass: password } : undefined,
  };
}

/** Email over HTTPS (port 443). Works on hosts that block SMTP ports, e.g. Railway below the Pro plan. */
export function brevoTransport(apiKey, fetchImpl = fetch) {
  const call = async (path, init = {}) => {
    const res = await fetchImpl(`https://api.brevo.com/v3${path}`, {
      ...init,
      headers: { 'api-key': apiKey, accept: 'application/json', 'content-type': 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = new Error(data.message || `Brevo request failed with status ${res.status}`);
      error.code = data.code || 'EMAIL_API_ERROR';
      error.responseCode = res.status;
      throw error;
    }
    return data;
  };
  return {
    verify: () => call('/account'),
    async sendMail({ from: rawFrom, to, replyTo, subject, html, text }) {
      // Hosting dashboards keep surrounding quotes as part of the value; remove them.
      const from = String(rawFrom).trim().replace(/^(["'])(.*)\1$/, '$2');
      const m = /^\s*"?(.*?)"?\s*<([^>]+)>\s*$/.exec(from);
      const sender = m ? { name: m[1] || 'HotelUpWala', email: m[2] } : { name: 'HotelUpWala', email: from };
      const data = await call('/smtp/email', { method: 'POST', body: JSON.stringify({ sender, to: [{ email: to }],
          ...(replyTo && { replyTo: { email: replyTo } }), subject, htmlContent: html, textContent: text }) });
      return { messageId: data.messageId };
    },
  };
}

const emailConfigured = Boolean(env.BREVO_API_KEY || env.EMAIL_HOST);
const provider = env.BREVO_API_KEY ? { provider: 'brevo' } : { provider: 'smtp', host: env.EMAIL_HOST, port: env.EMAIL_PORT };

function createMailer() {
  if (env.isTest && !env.EMAIL_HOST) return nodemailer.createTransport({ jsonTransport: true });
  if (env.BREVO_API_KEY && !env.isTest) return brevoTransport(env.BREVO_API_KEY);
  if (env.EMAIL_HOST) return nodemailer.createTransport(smtpTransportOptions());
  return nodemailer.createTransport({ jsonTransport: true }); // nothing configured: messages are captured, not sent
}
const transporter = createMailer();

/** In tests (and when SMTP is not configured) every message is captured here so flows can be asserted without a mail server. */
export const emailOutbox = [];

const safeSmtpText = (value) => {
  if (value === undefined || value === null) return undefined;
  let text = String(value);
  for (const secret of [env.EMAIL_PASSWORD, env.EMAIL_USER, env.BREVO_API_KEY].filter(Boolean)) {
    text = text.split(secret).join('[REDACTED]');
  }
  return text
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\b(authorization\s*[:=]\s*)(?:basic|bearer)\s+\S+/gi, '$1[REDACTED]')
    .replace(/\b(password|pass|secret|token)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 300);
};

export function smtpErrorContext(error) {
  const message = typeof error === 'string' ? error : error?.message || error?.response;
  return {
    errorName: safeSmtpText(error?.name) || (typeof error === 'string' ? 'Error' : undefined),
    errorCode: safeSmtpText(error?.code),
    message: safeSmtpText(message) || 'SMTP operation failed without error details',
    command: safeSmtpText(error?.command),
    responseCode: Number.isInteger(Number(error?.responseCode)) ? Number(error.responseCode) : undefined,
    response: safeSmtpText(error?.response),
  };
}

export async function verifySmtpTransport(transport = transporter) {
  try {
    await transport.verify();
    logger.info('email.smtp.verify.succeeded', provider);
    return true;
  } catch (error) {
    logger.error('email.smtp.verify.failed', {
      ...provider,
      ...smtpErrorContext(error),
    });
    return false;
  }
}

let verificationPromise;
export function verifyEmailConnection() {
  if (!emailConfigured) return Promise.resolve(false);
  if (!verificationPromise) verificationPromise = verifySmtpTransport(transporter);
  return verificationPromise;
}

export async function sendMail({ to, replyTo, subject, html, text }, mailTransport = transporter) {
  try {
    const info = await mailTransport.sendMail({ from: env.EMAIL_FROM, to, ...(replyTo && { replyTo }), subject, html, text: text || html?.replace(/<[^>]+>/g, ' ') });
    if (!emailConfigured) {
      if (!env.isProd) {
        emailOutbox.push({ to, subject, html, text });
        if (emailOutbox.length > 200) emailOutbox.shift();
      }
      if (!env.isTest) logger.info(`[email:not-sent (SMTP not configured)] to=${to} subject="${subject}"`);
    }
    return { sent: emailConfigured || !env.isProd, messageId: info.messageId };
  } catch (e) {
    const diagnostics = smtpErrorContext(e);
    logger.error('email.send.failed', diagnostics);
    return { sent: false, error: diagnostics.message };
  }
}
// Website enquiries and support tickets go to the support inbox. Values come from users, so escape them.
const escapeText = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function sendToSupport({ subject, fields, replyTo }) {
  const entries = Object.entries(fields).filter(([, value]) => value);
  return sendMail({
    to: env.SUPPORT_EMAIL,
    replyTo,
    subject: String(subject).replace(/[\r\n]+/g, ' ').slice(0, 150),
    html: entries.map(([key, value]) => `<p><strong>${escapeText(key)}:</strong><br>${escapeText(value).replace(/\n/g, '<br>')}</p>`).join(''),
    text: entries.map(([key, value]) => `${key}: ${value}`).join('\n'),
  });
}