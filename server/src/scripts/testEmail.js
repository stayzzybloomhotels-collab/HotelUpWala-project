// Usage (from server/): node src/scripts/testEmail.js you@example.com
import env from '../config/env.js';
import { sendMail, verifyEmailConnection } from '../services/emailService.js';

const to = process.argv[2];
if (!to) {
  console.error('Usage: node src/scripts/testEmail.js you@example.com');
  process.exit(1);
}
if (!env.BREVO_API_KEY && !env.EMAIL_HOST) {
  console.error('Email is not configured: BREVO_API_KEY and EMAIL_HOST are both empty.');
  process.exit(1);
}

console.log(`Provider: ${env.BREVO_API_KEY ? 'brevo (HTTPS)' : `smtp ${env.EMAIL_HOST}:${env.EMAIL_PORT}`}`);
const connected = await verifyEmailConnection();
if (!connected) process.exit(1);

const result = await sendMail({ to, subject: 'HotelUpWala test email', html: '<p>Email is working.</p>' });
console.log(result.sent ? 'Accepted by provider. Check inbox and spam.' : `FAILED: ${result.error}`);
process.exit(result.sent ? 0 : 1);