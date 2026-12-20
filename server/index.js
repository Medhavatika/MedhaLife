'use strict';

require('./env');
const path = require('node:path');
const { createApp } = require('./app');
const { openDatabase } = require('./db');

const isProduction = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || (isProduction ? '0.0.0.0' : '127.0.0.1');
const dbPath = process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'medhaskill.db');

// Set TRUST_PROXY when running behind a reverse proxy or load balancer
// (e.g. TRUST_PROXY=1 for one hop) so rate limits see the real client IP.
function parseTrustProxy(value) {
  if (!value) return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

// PUBLIC_URL is the address users type, e.g. https://medhaskill.in. It is
// used in password reset links and to recognise the site's own requests.
function parsePublicOrigin(value) {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    console.error(`PUBLIC_URL is not a valid URL: ${value}`);
    process.exit(1);
  }
}

const retention = process.env.ACTIVITY_RETENTION_DAYS;
const activityRetentionDays = retention === undefined ? 365 : Number(retention);
if (!Number.isInteger(activityRetentionDays) || activityRetentionDays < 0) {
  console.error('ACTIVITY_RETENTION_DAYS must be a whole number of days (0 keeps activity forever).');
  process.exit(1);
}

const publicOrigin = parsePublicOrigin(process.env.PUBLIC_URL);
if (isProduction && publicOrigin && !publicOrigin.startsWith('https://')) {
  console.warn('Warning: PUBLIC_URL is not https. Session cookies are Secure in production, so sign-in only works over HTTPS.');
}

const db = openDatabase(dbPath);
const app = createApp({
  db,
  secureCookies: isProduction,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  publicOrigin,
  logRequests: process.env.LOG_REQUESTS ? process.env.LOG_REQUESTS !== '0' : isProduction,
  activityRetentionDays,
});

function maintain() {
  try {
    const removed = app.locals.runMaintenance();
    if (removed.sessions || removed.resetLinks || removed.activity) {
      console.log('Maintenance removed', removed);
    }
  } catch (err) {
    console.error('Maintenance failed:', err);
  }
}
maintain();
setInterval(maintain, 60 * 60 * 1000).unref();

const server = app.listen(port, host, () => {
  console.log(`MedhaSkill running at ${publicOrigin || `http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`}`);
});

server.on('error', (err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${port} is already in use.` : err);
  process.exit(1);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down`);
  // Give open requests a few seconds to finish, then stop regardless.
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// A crash leaves the process in an unknown state: log it and exit so the
// process manager (Docker, systemd, the host platform) starts a fresh one.
process.on('unhandledRejection', (err) => {
  console.error('Unhandled rejection:', err);
  process.exit(1);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  process.exit(1);
});
