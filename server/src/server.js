import http from 'node:http';
import env from './config/env.js';
import logger from './config/logger.js';
import { connectDB, disconnectDB } from './config/db.js';
import { verifyEmailConnection } from './services/emailService.js';
import app from './app.js';

async function main() {
  await connectDB();
  const { getSettings } = await import('./services/settingsService.js');
  await getSettings({ fresh: true });
  const server = http.createServer(app);

  const { initSockets } = await import('./sockets/index.js').catch(() => ({ initSockets: null }));
  if (initSockets) initSockets(server);
  const jobs = await import('./jobs/index.js').catch(() => null);
  if (jobs && env.ENABLE_JOBS) jobs.startJobs();

  server.listen(env.PORT, () => logger.info(`HotelUpWala API listening on :${env.PORT} (${env.NODE_ENV})`));
  if (env.BREVO_API_KEY || env.EMAIL_HOST) void verifyEmailConnection();
  else if (env.isProd) logger.error('Email is NOT configured: set BREVO_API_KEY (or EMAIL_HOST) and EMAIL_FROM');

  const shutdown = async (sig) => {
    logger.info(`${sig} received, shutting down`);
    jobs?.stopJobs?.();
    server.close(async () => { await disconnectDB(); process.exit(0); });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  ['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => shutdown(s)));
}
process.on('unhandledRejection', (r) => logger.error('Unhandled rejection', r));
main().catch((e) => { logger.error('Fatal startup error', e); process.exit(1); });