'use strict';

// Writes a consistent copy of the database while the server keeps running,
// then deletes the oldest copies beyond BACKUP_KEEP (default 14):
//
//   npm run backup
//
// Run it daily from cron or your host's scheduler, and copy the backups
// folder off the server: a backup on the same disk does not survive the
// disk.

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

function backupDatabase(dbPath, backupDir, keep = 14) {
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const target = path.join(backupDir, `medhaskill-${stamp}.db`);

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.prepare('VACUUM INTO ?').run(target);
  } finally {
    db.close();
  }

  const old = fs.readdirSync(backupDir)
    .filter((name) => /^medhaskill-.*\.db$/.test(name))
    .sort()
    .reverse()
    .slice(keep);
  for (const name of old) fs.rmSync(path.join(backupDir, name));

  return { file: target, removed: old };
}

if (require.main === module) {
  require('./env');
  const dataDir = path.join(__dirname, '..', 'data');
  const dbPath = process.env.DATABASE_PATH || path.join(dataDir, 'medhaskill.db');
  const backupDir = process.env.BACKUP_DIR || path.join(path.dirname(dbPath), 'backups');
  const keep = Number(process.env.BACKUP_KEEP) || 14;

  if (!fs.existsSync(dbPath)) {
    console.error(`No database at ${dbPath}.`);
    process.exit(1);
  }
  const { file, removed } = backupDatabase(dbPath, backupDir, keep);
  console.log(`Backed up to ${file}`);
  if (removed.length) console.log(`Removed ${removed.length} older backup(s).`);
}

module.exports = { backupDatabase };
