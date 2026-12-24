import { describe, it, expect } from 'vitest';
import { paymentErrorContext } from '../../src/modules/payments/paymentDiagnostics.js';
import { preserveRazorpayNetworkError, RAZORPAY_REQUEST_TIMEOUT_MS } from '../../src/modules/payments/providers/razorpay.js';

describe('payment error diagnostics', () => {
  it('keeps provider diagnostics while redacting sensitive data', () => {
    const error = Object.assign(new Error('Razorpay rejected rzp_live_abc123 for guest@example.com'), {
      statusCode: 400,
      error: {
        code: 'BAD_REQUEST_ERROR',
        source: 'business',
        step: 'payment_initiation',
        reason: 'authentication_failed',
        description: 'Could not authenticate rzp_live_abc123 for guest@example.com using whsec_test_webhook_secret',
      },
    });

    const context = paymentErrorContext(error);
    expect(context).toMatchObject({
      errorName: 'Error',
      httpStatus: 400,
      errorCode: 'BAD_REQUEST_ERROR',
      source: 'business',
      step: 'payment_initiation',
      reason: 'authentication_failed',
    });
    expect(context.description).not.toContain('rzp_live_abc123');
    expect(context.description).not.toContain('guest@example.com');
    expect(context.description).not.toContain('whsec_test_webhook_secret');
  });

  it('extracts Razorpay plain-object errors and never returns undefined descriptions', () => {
    expect(paymentErrorContext({
      statusCode: 502,
      error: { code: 'GATEWAY_ERROR', description: 'Gateway timeout', reason: 'timeout' },
    })).toMatchObject({
      httpStatus: 502,
      errorCode: 'GATEWAY_ERROR',
      razorpayErrorCode: 'GATEWAY_ERROR',
      description: 'Gateway timeout',
    });
    expect(paymentErrorContext({ code: 'ETIMEDOUT' }).description).toBe('Gateway operation failed without error details');
    expect(paymentErrorContext('Connection timeout').description).toBe('Connection timeout');
  });

  it('preserves useful network errors for the Razorpay SDK wrapper', () => {
    const networkError = Object.assign(new Error('connect ETIMEDOUT'), { code: 'ETIMEDOUT' });
    const normalized = preserveRazorpayNetworkError(networkError);
    expect(normalized.response.data.error).toEqual({ code: 'ETIMEDOUT', description: 'connect ETIMEDOUT' });
    expect(paymentErrorContext({
      statusCode: normalized.response.status,
      error: normalized.response.data.error,
    })).toMatchObject({ errorCode: 'ETIMEDOUT', description: 'connect ETIMEDOUT' });
    expect(RAZORPAY_REQUEST_TIMEOUT_MS).toBe(10_000);
  });
});
