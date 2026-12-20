'use strict';

const express = require('express');
const { requireUser, requireRole, requireSameOriginJson } = require('./auth');
const { parseRange } = require('./activity');
const { createResetToken, resetUrl } = require('./password-reset');

// Who may act on whom:
//   admin   - any account except admins (including their own)
//   teacher - only students who chose them, and only once approved
//   student - only themselves, read-only
function createDashboardRouter(db, activity) {
  const stmt = {
    approvedTeachers: db.prepare(
      "SELECT id, name FROM users WHERE role = 'teacher' AND status = 'approved' ORDER BY name COLLATE NOCASE"
    ),
    userById: db.prepare('SELECT id, name, role, status, teacher_id FROM users WHERE id = ?'),
    setStatus: db.prepare(
      'UPDATE users SET status = ?, reviewed_by = ?, reviewed_at = ? WHERE id = ?'
    ),
    setTeacher: db.prepare('UPDATE users SET teacher_id = ? WHERE id = ?'),
    deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
    approvedTeacher: db.prepare(
      "SELECT id FROM users WHERE id = ? AND role = 'teacher' AND status = 'approved'"
    ),
  };

  // Returns the target user if the signed-in user may manage them, else null.
  // Teachers get null (not "forbidden") for other teachers' students, so they
  // cannot probe which accounts exist.
  function manageableTarget(req) {
    const target = stmt.userById.get(Number(req.params.id));
    if (!target) return null;
    const me = req.user;
    if (me.status !== 'approved' || target.id === me.id) return null;
    if (me.role === 'admin') return target.role === 'admin' ? null : target;
    if (me.role === 'teacher') {
      return target.role === 'student' && target.teacher_id === me.id ? target : null;
    }
    return null;
  }

  const router = express.Router();

  // Public: the sign-up form's list of teachers to choose from.
  router.get('/teachers', (req, res) => {
    res.json({ teachers: stmt.approvedTeachers.all() });
  });

  router.get('/me/overview', requireUser, (req, res) => {
    res.json(activity.studentOverview(req.user.id));
  });

  router.get('/teacher/overview', requireRole('teacher'), (req, res) => {
    const range = parseRange(req.query);
    res.json({
      range: { days: range.days },
      summary: activity.studentSummary(req.user.id, range),
      daily: activity.dailyActiveStudents(req.user.id, range),
      courses: activity.courseOpens(req.user.id, range),
      students: activity.people({ teacherId: req.user.id, range }),
    });
  });

  router.get('/admin/overview', requireRole('admin'), (req, res) => {
    const range = parseRange(req.query);
    const people = activity.people({ range });
    const teachers = { pending: 0, approved: 0, rejected: 0 };
    for (const person of people) {
      if (person.role === 'teacher') teachers[person.status] += 1;
    }
    res.json({
      range: { days: range.days },
      summary: { ...activity.studentSummary(null, range), teachers },
      daily: activity.dailyActiveStudents(null, range),
      courses: activity.courseOpens(null, range),
      people,
    });
  });

  router.get('/users/:id/activity', requireUser, (req, res) => {
    const isSelf = Number(req.params.id) === req.user.id;
    const target = isSelf ? req.user : manageableTarget(req);
    if (!target) return res.status(404).json({ error: 'not_found' });
    res.json({ activity: activity.recentActivity(target.id) });
  });

  router.post('/users/:id/status', requireSameOriginJson, requireUser, (req, res) => {
    const status = req.body?.status;
    if (status !== 'approved' && status !== 'rejected') {
      return res.status(400).json({ error: 'invalid_status' });
    }
    const target = manageableTarget(req);
    if (!target) return res.status(404).json({ error: 'not_found' });

    stmt.setStatus.run(status, req.user.id, Date.now(), target.id);
    res.json({ ok: true });
  });

  router.post('/users/:id/teacher', requireSameOriginJson, requireRole('admin'), (req, res) => {
    const target = manageableTarget(req);
    if (!target || target.role !== 'student') return res.status(404).json({ error: 'not_found' });

    const teacherId = req.body?.teacherId == null ? null : Number(req.body.teacherId);
    if (teacherId !== null && !(Number.isInteger(teacherId) && stmt.approvedTeacher.get(teacherId))) {
      return res.status(400).json({ error: 'invalid_teacher' });
    }
    stmt.setTeacher.run(teacherId, target.id);
    res.json({ ok: true });
  });

  // A one-time link the teacher or admin hands to the user. Only the newest
  // link for a user works; it expires after 24 hours.
  router.post('/users/:id/reset-link', requireSameOriginJson, requireUser, (req, res) => {
    const target = manageableTarget(req);
    if (!target) return res.status(404).json({ error: 'not_found' });

    const { token, expiresAt } = createResetToken(db, target.id, req.user.id);
    const base = req.app.locals.publicOrigin || `${req.protocol}://${req.get('host')}`;
    res.json({ url: resetUrl(base, token), expiresAt });
  });

  // Deletes the account with its sessions, activity and reset links. A
  // deleted teacher's students stay, without a teacher, for an admin to
  // reassign.
  router.delete('/users/:id', requireSameOriginJson, requireRole('admin'), (req, res) => {
    const target = manageableTarget(req);
    if (!target) return res.status(404).json({ error: 'not_found' });
    stmt.deleteUser.run(target.id);
    res.json({ ok: true });
  });

  return router;
}

module.exports = { createDashboardRouter };
