'use strict';

// Makes an existing account an approved admin. Admins cannot sign up through
// the website, so this is how the first one is created:
//
//   npm run make-admin -- someone@example.com
//
// Uses DATABASE_PATH if set, like the server.

require('./env');
const path = require('node:path');
const { openDatabase } = require('./db');

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- <email of an existing account>');
  process.exit(1);
}

const dbPath = process.env.DATABASE_PATH || path.join(__dirname, '..', 'data', 'medhaskill.db');
const db = openDatabase(dbPath);

const result = db
  .prepare(`
    UPDATE users
    SET role = 'admin', status = 'approved', teacher_id = NULL, reviewed_at = ?
    WHERE email = ?`)
  .run(Date.now(), email);
db.close();

if (result.changes === 0) {
  console.error(`No account found for ${email}. Sign up on the website first, then run this again.`);
  process.exit(1);
}
console.log(`${email} is now an admin.`);
