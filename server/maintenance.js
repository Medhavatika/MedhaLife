'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;

// Housekeeping the server runs at start-up and then hourly: drops expired
// sessions and spent reset links, trims old activity, and keeps SQLite's
// query planner statistics fresh.
function createMaintenance(db, { activityRetentionDays = 365 } = {}) {
  const deleteSessions = db.prepare('DELETE FROM sessions WHERE expires_at <= ?');
  const deleteResets = db.prepare(
    'DELETE FROM password_resets WHERE expires_at <= ? OR used_at IS NOT NULL'
  );
  const deleteActivity = db.prepare('DELETE FROM activity WHERE created_at < ?');

  return function runMaintenance(now = Date.now()) {
    const removed = {
      sessions: Number(deleteSessions.run(now).changes),
      resetLinks: Number(deleteResets.run(now).changes),
      activity: activityRetentionDays > 0
        ? Number(deleteActivity.run(now - activityRetentionDays * DAY_MS).changes)
        : 0,
    };
    db.exec('PRAGMA optimize');
    return removed;
  };
}

module.exports = { createMaintenance };
