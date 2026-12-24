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

const transporter = env.EMAIL_HOST
  ? nodemailer.createTransport(smtpTransportOptions())
  : nodemailer.createTransport({ jsonTransport: true }); // no SMTP configured: messages are captured, not sent

/** In tests (and when SMTP is not configured) every message is captured here so flows can be asserted without a mail server. */
export const emailOutbox = [];

const safeSmtpText = (value) => {
  if (value === undefined || value === null) return undefined;
  let text = String(value);
  for (const secret of [env.EMAIL_PASSWORD, env.EMAIL_USER].filter(Boolean)) {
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
    logger.info('email.smtp.verify.succeeded', { host: env.EMAIL_HOST, port: env.EMAIL_PORT });
    return true;
  } catch (error) {
    logger.error('email.smtp.verify.failed', {
      host: env.EMAIL_HOST,
      port: env.EMAIL_PORT,
      ...smtpErrorContext(error),
    });
    return false;
  }
}

let verificationPromise;
export function verifyEmailConnection() {
  if (!env.EMAIL_HOST) return Promise.resolve(false);
  if (!verificationPromise) verificationPromise = verifySmtpTransport(transporter);
  return verificationPromise;
}

export async function sendMail({ to, subject, html, text }, mailTransport = transporter) {
  try {
    const info = await mailTransport.sendMail({ from: env.EMAIL_FROM, to, subject, html, text: text || html?.replace(/<[^>]+>/g, ' ') });
    if (!env.EMAIL_HOST) {
      if (!env.isProd) {
        emailOutbox.push({ to, subject, html, text });
        if (emailOutbox.length > 200) emailOutbox.shift();
      }
      if (!env.isTest) logger.info(`[email:not-sent (SMTP not configured)] to=${to} subject="${subject}"`);
    }
    return { sent: Boolean(env.EMAIL_HOST) || !env.isProd, messageId: info.messageId };
  } catch (e) {
    const diagnostics = smtpErrorContext(e);
    logger.error('email.send.failed', diagnostics);
    return { sent: false, error: diagnostics.message };
  }
}
