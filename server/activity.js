'use strict';

const { COURSE_IDS } = require('./courses');

const DAY_MS = 24 * 60 * 60 * 1000;
const OPEN_TYPES = "('module_open', 'notes_open')";

// Dashboards ask for one of these ranges. tzMinutes is the viewer's offset
// from UTC (IST = 330), so "per day" means the viewer's calendar days.
function parseRange(query) {
  const days = [7, 30, 90].includes(Number(query.days)) ? Number(query.days) : 30;
  const tz = Number.parseInt(query.tz, 10);
  const tzMinutes = Number.isFinite(tz) ? Math.max(-840, Math.min(840, tz)) : 0;

  const tzMs = tzMinutes * 60 * 1000;
  const nowLocal = Date.now() + tzMs;
  const startOfTodayLocal = nowLocal - (nowLocal % DAY_MS);
  const firstDayLocal = startOfTodayLocal - (days - 1) * DAY_MS;
  const dayKeys = [];
  for (let t = firstDayLocal; t <= startOfTodayLocal; t += DAY_MS) {
    dayKeys.push(new Date(t).toISOString().slice(0, 10));
  }
  return { days, tzMinutes, since: firstDayLocal - tzMs, dayKeys };
}

function createActivityStore(db) {
  const insert = db.prepare(
    'INSERT INTO activity (user_id, type, course_id, created_at) VALUES (?, ?, ?, ?)'
  );

  // Which students a view covers: all of them (admin) or one teacher's.
  function studentScope(teacherId) {
    return teacherId == null
      ? { sql: "u.role = 'student'", params: [] }
      : { sql: "u.role = 'student' AND u.teacher_id = ?", params: [teacherId] };
  }

  function log(userId, type, courseId = null) {
    insert.run(userId, type, courseId, Date.now());
  }

  function studentSummary(teacherId, range) {
    const scope = studentScope(teacherId);
    const byStatus = { pending: 0, approved: 0, rejected: 0 };
    for (const row of db
      .prepare(`SELECT u.status, COUNT(*) AS n FROM users u WHERE ${scope.sql} GROUP BY u.status`)
      .all(...scope.params)) {
      byStatus[row.status] = row.n;
    }

    const activeStudents = db
      .prepare(`
        SELECT COUNT(DISTINCT a.user_id) AS n
        FROM activity a JOIN users u ON u.id = a.user_id
        WHERE ${scope.sql} AND a.created_at >= ?`)
      .get(...scope.params, range.since).n;

    const opens = db
      .prepare(`
        SELECT COUNT(*) AS n
        FROM activity a JOIN users u ON u.id = a.user_id
        WHERE ${scope.sql} AND a.type IN ${OPEN_TYPES} AND a.created_at >= ?`)
      .get(...scope.params, range.since).n;

    return { students: byStatus, activeStudents, opens };
  }

  function dailyActiveStudents(teacherId, range) {
    const scope = studentScope(teacherId);
    const rows = db
      .prepare(`
        SELECT strftime('%Y-%m-%d', a.created_at / 1000 + ?, 'unixepoch') AS day,
               COUNT(DISTINCT a.user_id) AS n
        FROM activity a JOIN users u ON u.id = a.user_id
        WHERE ${scope.sql} AND a.created_at >= ?
        GROUP BY day`)
      .all(range.tzMinutes * 60, ...scope.params, range.since);
    const counts = new Map(rows.map((r) => [r.day, r.n]));
    return range.dayKeys.map((day) => ({ day, value: counts.get(day) || 0 }));
  }

  function courseOpens(teacherId, range) {
    const scope = studentScope(teacherId);
    const rows = db
      .prepare(`
        SELECT a.course_id, COUNT(*) AS opens, COUNT(DISTINCT a.user_id) AS learners
        FROM activity a JOIN users u ON u.id = a.user_id
        WHERE ${scope.sql} AND a.type IN ${OPEN_TYPES} AND a.created_at >= ?
        GROUP BY a.course_id`)
      .all(...scope.params, range.since);
    const byCourse = new Map(rows.map((r) => [r.course_id, r]));
    return COURSE_IDS.map((courseId) => ({
      courseId,
      opens: byCourse.get(courseId)?.opens || 0,
      learners: byCourse.get(courseId)?.learners || 0,
    })).sort((a, b) => b.opens - a.opens);
  }

  // One row per person, with the activity figures the dashboards show.
  function people({ teacherId = null, range }) {
    const where = teacherId == null ? '1 = 1' : "u.role = 'student' AND u.teacher_id = ?";
    const params = teacherId == null ? [] : [teacherId];
    return db
      .prepare(`
        SELECT u.id, u.name, u.email, u.role, u.status, u.created_at AS createdAt,
               u.teacher_id AS teacherId, t.name AS teacherName,
               (SELECT MAX(created_at) FROM activity WHERE user_id = u.id) AS lastActiveAt,
               (SELECT COUNT(*) FROM activity
                 WHERE user_id = u.id AND type IN ${OPEN_TYPES} AND created_at >= ?) AS opens,
               (SELECT COUNT(DISTINCT course_id) FROM activity
                 WHERE user_id = u.id AND course_id IS NOT NULL) AS coursesOpened,
               (SELECT COUNT(*) FROM users s
                 WHERE s.teacher_id = u.id AND s.role = 'student' AND s.status = 'approved') AS studentCount,
               (SELECT COUNT(*) FROM users s
                 WHERE s.teacher_id = u.id AND s.role = 'student' AND s.status = 'pending') AS pendingCount,
               (SELECT COUNT(DISTINCT a.user_id) FROM activity a JOIN users s ON s.id = a.user_id
                 WHERE s.teacher_id = u.id AND s.role = 'student' AND a.created_at >= ?) AS activeStudents
        FROM users u LEFT JOIN users t ON t.id = u.teacher_id
        WHERE ${where}
        ORDER BY u.created_at DESC`)
      .all(range.since, range.since, ...params);
  }

  function recentActivity(userId, limit = 50) {
    return db
      .prepare(`
        SELECT type, course_id AS courseId, created_at AS createdAt
        FROM activity WHERE user_id = ?
        ORDER BY created_at DESC, id DESC
        LIMIT ?`)
      .all(userId, limit);
  }

  function studentOverview(userId) {
    const totals = db
      .prepare(`
        SELECT COUNT(DISTINCT course_id) AS coursesOpened,
               SUM(type IN ${OPEN_TYPES}) AS opens,
               MAX(created_at) AS lastActiveAt
        FROM activity WHERE user_id = ?`)
      .get(userId);
    const courses = db
      .prepare(`
        SELECT course_id AS courseId, MAX(created_at) AS lastOpenedAt, COUNT(*) AS opens
        FROM activity WHERE user_id = ? AND course_id IS NOT NULL
        GROUP BY course_id ORDER BY lastOpenedAt DESC`)
      .all(userId);
    return {
      totals: {
        coursesOpened: totals.coursesOpened || 0,
        opens: totals.opens || 0,
        lastActiveAt: totals.lastActiveAt,
      },
      courses,
      recent: recentActivity(userId, 15),
    };
  }

  return {
    log,
    studentSummary,
    dailyActiveStudents,
    courseOpens,
    people,
    recentActivity,
    studentOverview,
  };
}

module.exports = { createActivityStore, parseRange };
