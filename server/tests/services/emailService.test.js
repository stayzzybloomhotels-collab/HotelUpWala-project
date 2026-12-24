import { afterEach, describe, expect, it, vi } from 'vitest';
import logger from '../../src/config/logger.js';
import { sendMail, smtpErrorContext, smtpTransportOptions, verifySmtpTransport } from '../../src/services/emailService.js';

afterEach(() => vi.restoreAllMocks());

describe('SMTP transport configuration and diagnostics', () => {
  it('uses implicit TLS on 465 and STARTTLS on 587 with bounded timeouts', () => {
    const smtps = smtpTransportOptions({ host: 'smtp.example.test', port: 465, user: 'mailer', password: 'secret' });
    expect(smtps).toMatchObject({
      host: 'smtp.example.test',
      port: 465,
      secure: true,
      requireTLS: false,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
      tls: { minVersion: 'TLSv1.2' },
      auth: { user: 'mailer', pass: 'secret' },
    });

    const startTls = smtpTransportOptions({ host: 'smtp.example.test', port: 587 });
    expect(startTls).toMatchObject({ secure: false, requireTLS: true });
    expect(startTls.auth).toBeUndefined();
  });

  it('reports SMTP verification success and logs safe failure details', async () => {
    const success = await verifySmtpTransport({ verify: vi.fn().mockResolvedValue(true) });
    expect(success).toBe(true);

    const logError = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const failure = await verifySmtpTransport({
      verify: vi.fn().mockRejectedValue(Object.assign(new Error('Invalid login password=do-not-log'), {
        code: 'EAUTH',
        command: 'AUTH PLAIN',
        responseCode: 535,
      })),
    });
    expect(failure).toBe(false);
    expect(logError).toHaveBeenCalledWith('email.smtp.verify.failed', expect.objectContaining({
      errorCode: 'EAUTH',
      command: 'AUTH PLAIN',
      responseCode: 535,
    }));
    expect(JSON.stringify(logError.mock.calls)).not.toContain('do-not-log');
  });

  it('returns a failed send result and formats message-less errors safely', async () => {
    const logError = vi.spyOn(logger, 'error').mockImplementation(() => {});
    const result = await sendMail(
      { to: 'recipient@example.test', subject: 'Reset', text: 'reset link' },
      { sendMail: vi.fn().mockRejectedValue({ code: 'ETIMEDOUT', command: 'CONN' }) },
    );
    expect(result).toMatchObject({ sent: false, error: 'SMTP operation failed without error details' });
    expect(JSON.stringify(logError.mock.calls)).not.toContain('recipient@example.test');
    expect(smtpErrorContext('Connection timeout')).toMatchObject({
      errorName: 'Error',
      message: 'Connection timeout',
    });
  });
});
