'use strict';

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

const db = openDatabase(dbPath);
const app = createApp({
  db,
  secureCookies: isProduction,
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
});

app.locals.pruneExpiredSessions();
setInterval(() => app.locals.pruneExpiredSessions(), 60 * 60 * 1000).unref();

const server = app.listen(port, host, () => {
  console.log(`MedhaSkill running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
