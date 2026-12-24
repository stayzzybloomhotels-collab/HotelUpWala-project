import env from '../../config/env.js';
import logger from '../../config/logger.js';

const redact = (value) => {
  if (value === undefined || value === null) return undefined;
  let text = String(value);
  for (const secret of [env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET, env.EMAIL_PASSWORD].filter(Boolean)) {
    text = text.split(secret).join('[REDACTED]');
  }
  return text
    .replace(/\brzp_(?:live|test)_[A-Za-z0-9]+\b/gi, '[REDACTED_KEY_ID]')
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[REDACTED_EMAIL]')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[REDACTED_PHONE]')
    .replace(/\b(authorization\s*[:=]\s*)(?:basic|bearer)\s+\S+/gi, '$1[REDACTED]')
    .replace(/\b(password|pass|secret|token)\s*[:=]\s*[^\s,;]+/gi, '$1=[REDACTED]')
    .slice(0, 300);
};

const safeString = (value) => {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;
  return redact(value);
};

export function paymentErrorContext(error) {
  const responseData = error?.response?.data;
  const body = error?.error && typeof error.error === 'object'
    ? error.error
    : responseData?.error && typeof responseData.error === 'object'
      ? responseData.error
      : responseData && typeof responseData === 'object'
        ? responseData
        : {};
  const status = error?.statusCode ?? error?.status ?? error?.response?.status;
  const message = typeof error === 'string' ? error : body.description ?? error?.description ?? error?.message;
  return {
    errorName: safeString(error?.name) || (typeof error === 'string' ? 'Error' : undefined),
    httpStatus: Number.isInteger(Number(status)) ? Number(status) : undefined,
    responseStatus: Number.isInteger(Number(error?.response?.status)) ? Number(error.response.status) : undefined,
    errorCode: safeString(body.code ?? error?.code),
    razorpayErrorCode: safeString(body.code),
    source: safeString(body.source),
    step: safeString(body.step),
    reason: safeString(body.reason),
    description: safeString(message) || 'Gateway operation failed without error details',
  };
}

export function logPaymentGatewaySelection(provider) {
  logger.info('payment.gateway.selected', { provider });
}

export function logPaymentGatewayInitialization(keyMode) {
  logger.info('payment.gateway.razorpay.initialized', {
    provider: 'razorpay',
    keyIdConfigured: true,
    keySecretConfigured: true,
    keyMode,
  });
}

export function logPaymentGatewayFailure(operation, provider, error) {
  logger.error('payment.gateway.operation_failed', {
    operation,
    provider,
    ...paymentErrorContext(error),
  });
}

export function logPaymentSetupFailure(operation, error) {
  logger.error('payment.setup.failed', {
    operation,
    ...paymentErrorContext(error),
  });
}
