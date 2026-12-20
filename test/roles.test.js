'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createApp } = require('../server/app');
const { openDatabase } = require('../server/db');

let server;
let baseUrl;
let db;

before(async () => {
  db = openDatabase(':memory:');
  const app = createApp({
    db,
    rateLimits: { signupPerIp: { windowMs: 60_000, max: 1000 } },
  });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function call(method, urlPath, { cookie, body } = {}) {
  const res = await fetch(baseUrl + urlPath, {
    method,
    redirect: 'manual',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON (redirects, pages)
  }
  return { status: res.status, json, location: res.headers.get('location'), res };
}

async function signUp(name, extra = {}) {
  const email = `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`;
  const r = await call('POST', '/api/auth/signup', {
    body: { name, email, password: 'password-123', ...extra },
  });
  assert.equal(r.status, 201, `sign-up for ${name}: ${JSON.stringify(r.json)}`);
  const cookie = r.res.headers.getSetCookie().find((c) => c.startsWith('msk_session=')).split(';')[0];
  return { cookie, user: r.json.user };
}

const setStatus = (actor, target, status) =>
  call('POST', `/api/users/${target.user.id}/status`, { cookie: actor.cookie, body: { status } });

// Shared cast, built up by the tests in order.
const cast = {};

test('an admin can only be made from the command line, not by sign-up', async () => {
  const r = await call('POST', '/api/auth/signup', {
    body: { name: 'Sneaky', email: 'sneaky@example.com', password: 'password-123', role: 'admin' },
  });
  assert.equal(r.status, 400);
  assert.equal(r.json.error, 'invalid_role');

  cast.admin = await signUp('Admin One');
  db.prepare("UPDATE users SET role = 'admin', status = 'approved' WHERE id = ?").run(cast.admin.user.id);
  const me = await call('GET', '/api/auth/me', { cookie: cast.admin.cookie });
  assert.equal(me.json.user.role, 'admin');
});

test('a new teacher waits for an admin before getting a dashboard or being listed', async () => {
  cast.t1 = await signUp('Teacher One', { role: 'teacher' });
  assert.equal(cast.t1.user.role, 'teacher');
  assert.equal(cast.t1.user.status, 'pending');

  assert.equal((await call('GET', '/api/teacher/overview', { cookie: cast.t1.cookie })).status, 403);
  assert.deepEqual((await call('GET', '/api/teachers')).json.teachers, []);

  assert.equal((await setStatus(cast.admin, cast.t1, 'approved')).status, 200);
  assert.equal((await call('GET', '/api/teacher/overview', { cookie: cast.t1.cookie })).status, 200);
  assert.deepEqual((await call('GET', '/api/teachers')).json.teachers, [{ id: cast.t1.user.id, name: 'Teacher One' }]);

  cast.t2 = await signUp('Teacher Two', { role: 'teacher' });
  await setStatus(cast.admin, cast.t2, 'approved');
});

test('students can only pick an approved teacher', async () => {
  const pendingTeacher = await signUp('Teacher Pending', { role: 'teacher' });
  for (const teacherId of [pendingTeacher.user.id, cast.admin.user.id, 99999, 'abc']) {
    const r = await call('POST', '/api/auth/signup', {
      body: { name: 'X', email: `x${teacherId}@example.com`, password: 'password-123', teacherId },
    });
    assert.equal(r.status, 400, `teacherId ${teacherId}`);
    assert.equal(r.json.error, 'invalid_teacher');
  }

  cast.s1 = await signUp('Student One', { teacherId: cast.t1.user.id });
  assert.equal(cast.s1.user.status, 'pending');
  assert.deepEqual(cast.s1.user.teacher, { id: cast.t1.user.id, name: 'Teacher One' });
});

test('a pending student cannot open modules and is sent to the dashboard', async () => {
  const r = await call('GET', '/go/module/fitter-1', { cookie: cast.s1.cookie });
  assert.equal(r.status, 302);
  assert.equal(r.location, '/dashboard.html');
});

test("a teacher cannot see or approve another teacher's student", async () => {
  assert.equal((await setStatus(cast.t2, cast.s1, 'approved')).status, 404);
  assert.equal((await call('GET', `/api/users/${cast.s1.user.id}/activity`, { cookie: cast.t2.cookie })).status, 404);
  const t2View = await call('GET', '/api/teacher/overview', { cookie: cast.t2.cookie });
  assert.deepEqual(t2View.json.students, []);
});

test('the chosen teacher approves the student, who can then open modules', async () => {
  assert.equal((await setStatus(cast.t1, cast.s1, 'approved')).status, 200);
  const r = await call('GET', '/go/module/fitter-1', { cookie: cast.s1.cookie });
  assert.equal(r.status, 302);
  assert.equal(r.location, 'https://fitter-skilllab.vercel.app');
  await call('GET', '/go/notes/fitter-1', { cookie: cast.s1.cookie });
});

test("the teacher sees the student's activity and statistics", async () => {
  const view = (await call('GET', '/api/teacher/overview?days=7&tz=330', { cookie: cast.t1.cookie })).json;
  assert.equal(view.range.days, 7);
  assert.equal(view.daily.length, 7);
  assert.ok(view.daily.at(-1).value >= 1, 'today counts the active student');
  assert.equal(view.summary.students.approved, 1);
  assert.equal(view.summary.activeStudents, 1);
  assert.equal(view.summary.opens, 2);
  assert.deepEqual(view.courses[0], { courseId: 'fitter-1', opens: 2, learners: 1 });
  assert.equal(view.courses.length, 8);

  const [student] = view.students;
  assert.equal(student.name, 'Student One');
  assert.equal(student.opens, 2);
  assert.equal(student.coursesOpened, 1);
  assert.ok(student.lastActiveAt > 0);
  assert.equal(student.password_hash, undefined);

  const log = (await call('GET', `/api/users/${cast.s1.user.id}/activity`, { cookie: cast.t1.cookie })).json.activity;
  assert.deepEqual(log.map((a) => a.type), ['notes_open', 'module_open', 'signup']);
});

test('students see only their own data', async () => {
  const s1 = cast.s1.cookie;
  assert.equal((await call('GET', '/api/teacher/overview', { cookie: s1 })).status, 403);
  assert.equal((await call('GET', '/api/admin/overview', { cookie: s1 })).status, 403);
  assert.equal((await call('GET', `/api/users/${cast.t1.user.id}/activity`, { cookie: s1 })).status, 404);
  assert.equal((await setStatus(cast.s1, cast.t1, 'rejected')).status, 404);

  const overview = (await call('GET', '/api/me/overview', { cookie: s1 })).json;
  assert.deepEqual(overview.totals.coursesOpened, 1);
  assert.equal(overview.totals.opens, 2);
  assert.equal(overview.courses[0].courseId, 'fitter-1');
  assert.equal((await call('GET', `/api/users/${cast.s1.user.id}/activity`, { cookie: s1 })).status, 200);
});

test('teachers cannot approve teachers, reach the admin view, or change themselves', async () => {
  assert.equal((await call('GET', '/api/admin/overview', { cookie: cast.t1.cookie })).status, 403);
  assert.equal((await setStatus(cast.t1, cast.t2, 'rejected')).status, 404);
  assert.equal((await setStatus(cast.t1, cast.t1, 'approved')).status, 404);
  assert.equal((await setStatus(cast.t1, cast.s1, 'pending')).status, 400);
});

test('admins cannot change an admin, including themselves', async () => {
  assert.equal((await setStatus(cast.admin, cast.admin, 'rejected')).status, 404);
});

test('a student with no teacher can only be approved by an admin', async () => {
  cast.s2 = await signUp('Student Two');
  assert.equal(cast.s2.user.teacher, null);
  assert.equal((await setStatus(cast.t1, cast.s2, 'approved')).status, 404);
  assert.equal((await setStatus(cast.admin, cast.s2, 'approved')).status, 200);
});

test('the admin sees everyone and site-wide statistics', async () => {
  const view = (await call('GET', '/api/admin/overview', { cookie: cast.admin.cookie })).json;
  assert.deepEqual(view.summary.teachers, { pending: 1, approved: 2, rejected: 0 });
  assert.deepEqual(view.summary.students, { pending: 0, approved: 2, rejected: 0 });
  assert.equal(view.people.length, 6);

  const t1 = view.people.find((p) => p.id === cast.t1.user.id);
  assert.equal(t1.studentCount, 1);
  assert.equal(t1.activeStudents, 1);
});

test('the admin can move a student to another teacher', async () => {
  const move = (teacherId) =>
    call('POST', `/api/users/${cast.s1.user.id}/teacher`, { cookie: cast.admin.cookie, body: { teacherId } });

  assert.equal((await move(cast.admin.user.id)).status, 400);
  assert.equal((await move(cast.t2.user.id)).status, 200);

  const t1View = (await call('GET', '/api/teacher/overview', { cookie: cast.t1.cookie })).json;
  const t2View = (await call('GET', '/api/teacher/overview', { cookie: cast.t2.cookie })).json;
  assert.equal(t1View.students.length, 0);
  assert.equal(t2View.students[0].id, cast.s1.user.id);

  const teacherMove = await call('POST', `/api/users/${cast.s1.user.id}/teacher`, {
    cookie: cast.t2.cookie,
    body: { teacherId: cast.t1.user.id },
  });
  assert.equal(teacherMove.status, 403);
});

test('revoking access takes effect on the very next request', async () => {
  assert.equal((await setStatus(cast.admin, cast.t1, 'rejected')).status, 200);
  assert.equal((await call('GET', '/api/teacher/overview', { cookie: cast.t1.cookie })).status, 403);
  assert.equal((await call('GET', '/go/module/fitter-1', { cookie: cast.t1.cookie })).location, '/dashboard.html');

  assert.equal((await setStatus(cast.t2, cast.s1, 'rejected')).status, 200);
  assert.equal((await call('GET', '/go/module/fitter-1', { cookie: cast.s1.cookie })).location, '/dashboard.html');
});

test('dashboard actions refuse cross-site requests', async () => {
  const r = await fetch(`${baseUrl}/api/users/${cast.s1.user.id}/status`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cast.admin.cookie, Origin: 'https://evil.example' },
    body: JSON.stringify({ status: 'approved' }),
  });
  assert.equal(r.status, 403);
});

test('upgrading a database from before roles keeps accounts as pending students', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medhaskill-'));
  const file = path.join(dir, 'old.db');
  const old = new DatabaseSync(file);
  old.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
    INSERT INTO users (name, email, password_hash, created_at) VALUES ('Old User', 'old@example.com', 'x', 1);
  `);
  old.close();

  const upgraded = openDatabase(file);
  const row = upgraded.prepare('SELECT role, status, teacher_id FROM users').get();
  assert.deepEqual({ ...row }, { role: 'student', status: 'pending', teacher_id: null });
  assert.equal(upgraded.prepare('PRAGMA user_version').get().user_version, 2, 'every migration ran');
  assert.ok(upgraded.prepare("SELECT 1 FROM sqlite_master WHERE name = 'password_resets'").get());
  upgraded.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
