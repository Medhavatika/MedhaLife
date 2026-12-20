'use strict';

// Prints a one-time password reset link for any account. Teachers and
// admins issue these from the dashboard; this is for an admin who has lost
// their own password:
//
//   npm run reset-link -- someone@example.com
//
// Uses DATABASE_PATH and PUBLIC_URL if set, like the server.

require('./env');
const path = require('node:path');
const { openDatabase } = require('./db');
const { createResetToken, resetUrl } = require('./password-reset');

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run reset-link -- <email>');
  process.exit(1);
}

const dbPath = process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'medhaskill.db');
const base = process.env.PUBLIC_URL
  ? new URL(process.env.PUBLIC_URL).origin
  : `http://localhost:${Number(process.env.PORT) || 3000}`;

const db = openDatabase(dbPath);
const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
if (!user) {
  db.close();
  console.error(`No account found for ${email}.`);
  process.exit(1);
}
const { token, expiresAt } = createResetToken(db, user.id);
db.close();

console.log(resetUrl(base, token));
console.log(`Works once, until ${new Date(expiresAt).toISOString()}.`);
