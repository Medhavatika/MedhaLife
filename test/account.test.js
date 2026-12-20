'use strict';

// Password reset links, change password, account deletion, and the
// production plumbing: health check, compression, 404 page, PUBLIC_URL,
// housekeeping and backups.

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createApp } = require('../server/app');
const { openDatabase } = require('../server/db');
const { backupDatabase } = require('../server/backup');

const PUBLIC_URL = 'https://medhaskill.example';

let server;
let baseUrl;
let db;
let app;

before(async () => {
  db = openDatabase(':memory:');
  app = createApp({
    db,
    publicOrigin: PUBLIC_URL,
    rateLimits: {
      signupPerIp: { windowMs: 60_000, max: 1000 },
      loginPerIp: { windowMs: 60_000, max: 1000 },
    },
  });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
  await buildCast();
});

after(() => server.close());

async function call(method, urlPath, { cookie, body, headers = {} } = {}) {
  const res = await fetch(baseUrl + urlPath, {
    method,
    redirect: 'manual',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: res.status, json, text, res };
}

const sessionCookie = (res) =>
  res.headers.getSetCookie().find((c) => c.startsWith('msk_session='))?.split(';')[0];

const emailFor = (name) => `${name.toLowerCase().replace(/\s+/g, '.')}@example.com`;

async function signUp(name, extra = {}) {
  const r = await call('POST', '/api/auth/signup', {
    body: { name, email: emailFor(name), password: 'password-123', ...extra },
  });
  assert.equal(r.status, 201, `sign-up for ${name}: ${JSON.stringify(r.json)}`);
  return { cookie: sessionCookie(r.res), user: r.json.user };
}

async function login(name, password) {
  const r = await call('POST', '/api/auth/login', { body: { email: emailFor(name), password } });
  return { status: r.status, cookie: r.status === 200 ? sessionCookie(r.res) : null, json: r.json };
}

const me = async (cookie) => (await call('GET', '/api/auth/me', { cookie })).json.user;

const resetLink = (actor, target) =>
  call('POST', `/api/users/${target.user.id}/reset-link`, { cookie: actor.cookie, body: {} });

const tokenFrom = (url) => new URL(url).hash.replace('#token=', '');

const cast = {};

// Two admins, two approved teachers, and students for each teacher.
async function buildCast() {
  cast.admin = await signUp('Admin Root');
  db.prepare("UPDATE users SET role = 'admin', status = 'approved' WHERE id = ?").run(cast.admin.user.id);
  cast.admin2 = await signUp('Admin Two');
  db.prepare("UPDATE users SET role = 'admin', status = 'approved' WHERE id = ?").run(cast.admin2.user.id);

  for (const key of ['t1', 't2']) {
    cast[key] = await signUp(`Teacher ${key}`, { role: 'teacher' });
    db.prepare("UPDATE users SET status = 'approved' WHERE id = ?").run(cast[key].user.id);
  }
  cast.s1 = await signUp('Student One', { teacherId: cast.t1.user.id });
  cast.s2 = await signUp('Student Two', { teacherId: cast.t1.user.id });
  cast.s3 = await signUp('Student Three', { teacherId: cast.t2.user.id });
}

/* ---------- Reset links ---------- */

test('only a student\'s own teacher, or an admin, can make a reset link', async () => {
  assert.equal((await resetLink(cast.t2, cast.s1)).status, 404, 'another teacher');
  assert.equal((await resetLink(cast.s2, cast.s1)).status, 404, 'a classmate');
  assert.equal((await resetLink(cast.t1, cast.t2)).status, 404, 'a teacher on a teacher');
  assert.equal((await resetLink(cast.admin, cast.admin2)).status, 404, 'an admin on an admin');
  assert.equal((await resetLink(cast.admin, cast.admin)).status, 404, 'an admin on themselves');
  assert.equal((await resetLink({}, cast.s1)).status, 401, 'signed out');

  const byTeacher = await resetLink(cast.t1, cast.s1);
  assert.equal(byTeacher.status, 200);
  assert.ok(byTeacher.json.url.startsWith(`${PUBLIC_URL}/reset-password.html#token=`), byTeacher.json.url);
  assert.ok(byTeacher.json.expiresAt > Date.now() + 23 * 3600_000);

  assert.equal((await resetLink(cast.admin, cast.t1)).status, 200, 'an admin on a teacher');
});

test('a reset link refuses cross-site requests', async () => {
  const r = await call('POST', `/api/users/${cast.s1.user.id}/reset-link`, {
    cookie: cast.t1.cookie,
    body: {},
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(r.status, 403);
});

test('a reset link sets a new password once, signs out old sessions and signs in', async () => {
  const second = await login('Student One', 'password-123');
  assert.equal(second.status, 200);

  const { json } = await resetLink(cast.t1, cast.s1);
  const token = tokenFrom(json.url);

  const weak = await call('POST', '/api/auth/reset-password', { body: { token, password: 'short' } });
  assert.equal(weak.status, 400);
  assert.equal(weak.json.error, 'weak_password');

  const ok = await call('POST', '/api/auth/reset-password', { body: { token, password: 'new-password-456' } });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.user.id, cast.s1.user.id);
  const fresh = sessionCookie(ok.res);
  assert.ok(fresh, 'signed in with a new session');

  assert.equal(await me(cast.s1.cookie), null, 'first session signed out');
  assert.equal(await me(second.cookie), null, 'second session signed out');
  assert.equal((await me(fresh)).id, cast.s1.user.id);

  assert.equal((await login('Student One', 'password-123')).status, 401, 'old password refused');
  assert.equal((await login('Student One', 'new-password-456')).status, 200, 'new password works');

  const again = await call('POST', '/api/auth/reset-password', { body: { token, password: 'another-pass-789' } });
  assert.equal(again.status, 400);
  assert.equal(again.json.error, 'invalid_token');
  cast.s1.cookie = fresh;
});

test('a new link cancels the older one', async () => {
  const first = tokenFrom((await resetLink(cast.t1, cast.s2)).json.url);
  const second = tokenFrom((await resetLink(cast.t1, cast.s2)).json.url);
  const old = await call('POST', '/api/auth/reset-password', { body: { token: first, password: 'new-password-456' } });
  assert.equal(old.json.error, 'invalid_token');
  const ok = await call('POST', '/api/auth/reset-password', { body: { token: second, password: 'new-password-456' } });
  assert.equal(ok.status, 200);
});

test('expired, made-up and missing tokens are refused', async () => {
  const token = tokenFrom((await resetLink(cast.t2, cast.s3)).json.url);
  db.prepare('UPDATE password_resets SET expires_at = ? WHERE user_id = ?').run(Date.now() - 1, cast.s3.user.id);

  for (const body of [{ token }, { token: 'not-a-real-token' }, { token: '' }, {}]) {
    const r = await call('POST', '/api/auth/reset-password', { body: { ...body, password: 'new-password-456' } });
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.json.error, 'invalid_token');
  }
  assert.equal((await login('Student Three', 'password-123')).status, 200, 'password unchanged');
});

test('two requests racing with one token: exactly one wins', async () => {
  const token = tokenFrom((await resetLink(cast.t2, cast.s3)).json.url);
  const results = await Promise.all(['racer-one-111', 'racer-two-222'].map((password) =>
    call('POST', '/api/auth/reset-password', { body: { token, password } })));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  const winner = results[0].status === 200 ? 'racer-one-111' : 'racer-two-222';
  assert.equal((await login('Student Three', winner)).status, 200);
});

/* ---------- Change password ---------- */

test('change password checks the current one and keeps only this session', async () => {
  const other = await login('Teacher t2', 'password-123');
  const change = (body, cookie = cast.t2.cookie) =>
    call('POST', '/api/auth/change-password', { cookie, body });

  assert.equal((await change({ currentPassword: 'password-123', newPassword: 'new-password-456' }, null)).status, 401, 'signed out');

  const wrong = await change({ currentPassword: 'nope-nope-nope', newPassword: 'new-password-456' });
  assert.equal(wrong.status, 400);
  assert.equal(wrong.json.error, 'wrong_password');

  const weak = await change({ currentPassword: 'password-123', newPassword: 'short' });
  assert.equal(weak.json.error, 'weak_password');

  const ok = await change({ currentPassword: 'password-123', newPassword: 'new-password-456' });
  assert.equal(ok.status, 200);
  assert.equal((await me(cast.t2.cookie)).id, cast.t2.user.id, 'this session kept');
  assert.equal(await me(other.cookie), null, 'other session signed out');
  assert.equal((await login('Teacher t2', 'new-password-456')).status, 200);
  assert.equal((await login('Teacher t2', 'password-123')).status, 401);
});

test('changing the password cancels an outstanding reset link', async () => {
  const token = tokenFrom((await resetLink(cast.admin, cast.t2)).json.url);
  await call('POST', '/api/auth/change-password', {
    cookie: cast.t2.cookie,
    body: { currentPassword: 'new-password-456', newPassword: 'newer-password-789' },
  });
  const r = await call('POST', '/api/auth/reset-password', { body: { token, password: 'hijack-pass-000' } });
  assert.equal(r.json.error, 'invalid_token');
});

/* ---------- Deleting accounts ---------- */

test('only an admin can delete, and never themselves or another admin', async () => {
  const del = (actor, target) =>
    call('DELETE', `/api/users/${target.user.id}`, { cookie: actor.cookie, body: {} });
  assert.equal((await del(cast.t1, cast.s2)).status, 403, 'a teacher');
  assert.equal((await del(cast.admin, cast.admin)).status, 404, 'themselves');
  assert.equal((await del(cast.admin, cast.admin2)).status, 404, 'another admin');
  const crossSite = await call('DELETE', `/api/users/${cast.s2.user.id}`, {
    cookie: cast.admin.cookie, body: {}, headers: { Origin: 'https://evil.example' },
  });
  assert.equal(crossSite.status, 403);
  const noBody = await call('DELETE', `/api/users/${cast.s2.user.id}`, { cookie: cast.admin.cookie });
  assert.equal(noBody.status, 415, 'needs the JSON the dashboard sends');
});

test('deleting a teacher removes their data and leaves their students unassigned', async () => {
  const teacher = await signUp('Teacher Gone', { role: 'teacher' });
  db.prepare("UPDATE users SET status = 'approved' WHERE id = ?").run(teacher.user.id);
  const pupil = await signUp('Pupil Left', { teacherId: teacher.user.id });
  await resetLink(cast.admin, teacher);

  const r = await call('DELETE', `/api/users/${teacher.user.id}`, { cookie: cast.admin.cookie, body: {} });
  assert.equal(r.status, 200);

  const id = teacher.user.id;
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM users WHERE id = ?').get(id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM activity WHERE user_id = ?').get(id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM password_resets WHERE user_id = ?').get(id).n, 0);
  assert.equal(await me(teacher.cookie), null, 'signed out');

  const left = db.prepare('SELECT teacher_id FROM users WHERE id = ?').get(pupil.user.id);
  assert.equal(left.teacher_id, null);
  assert.equal((await call('DELETE', `/api/users/${id}`, { cookie: cast.admin.cookie, body: {} })).status, 404);
});

/* ---------- Production plumbing ---------- */

test('health check answers without caching', async () => {
  const r = await call('GET', '/healthz');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.equal(r.res.headers.get('cache-control'), 'no-store');
});

test('pages are compressed and carry the security headers', async () => {
  const r = await call('GET', '/courses.html', { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(r.status, 200);
  assert.equal(r.res.headers.get('content-encoding'), 'gzip');
  assert.match(r.res.headers.get('permissions-policy'), /camera=\(\)/);
  assert.ok(r.res.headers.get('content-security-policy'));
});

test('unknown pages get the 404 page, unknown APIs get JSON', async () => {
  const page = await call('GET', '/no-such-page');
  assert.equal(page.status, 404);
  assert.match(page.text, /Page not found/);
  const api = await call('GET', '/api/no-such-thing');
  assert.equal(api.status, 404);
  assert.equal(api.json.error, 'not_found');
  assert.equal((await call('GET', '/reset-password.html')).status, 200);
});

test('requests from the PUBLIC_URL origin are accepted, others refused', async () => {
  const from = (origin) => call('POST', '/api/auth/login', {
    body: { email: 'nobody@example.com', password: 'password-123' },
    headers: { Origin: origin },
  });
  assert.equal((await from(PUBLIC_URL)).status, 401, 'reaches the password check');
  assert.equal((await from('https://evil.example')).status, 403);
  assert.equal((await from('https://medhaskill.example.evil.example')).status, 403);
});

test('housekeeping drops expired sessions, spent links and old activity', () => {
  const now = Date.now();
  const day = 24 * 3600_000;
  const uid = cast.s2.user.id;
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run('expired-session', uid, now - 10 * day, now - day);
  db.prepare('INSERT INTO password_resets (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run('expired-reset', uid, now - 2 * day, now - day);
  db.prepare('INSERT INTO activity (user_id, type, created_at) VALUES (?, ?, ?)')
    .run(uid, 'login', now - 400 * day);
  const recent = db.prepare('SELECT COUNT(*) AS n FROM activity WHERE created_at > ?').get(now - day).n;

  const removed = app.locals.runMaintenance(now);
  assert.ok(removed.sessions >= 1);
  assert.ok(removed.resetLinks >= 1);
  assert.ok(removed.activity >= 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sessions WHERE token_hash = 'expired-session'").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM password_resets WHERE token_hash = 'expired-reset'").get().n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM activity WHERE created_at > ?').get(now - day).n, recent);
  assert.ok(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE expires_at > ?').get(now).n > 0, 'live sessions kept');
});

test('backups are readable copies, and only the newest are kept', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'medhaskill-backup-'));
  try {
    const dbPath = path.join(dir, 'live.db');
    const live = openDatabase(dbPath);
    live.prepare("INSERT INTO users (name, email, password_hash, created_at) VALUES ('Asha', 'asha@example.com', 'x', 0)").run();

    const backups = path.join(dir, 'backups');
    let last;
    for (let i = 0; i < 3; i++) {
      last = backupDatabase(dbPath, backups, 2);
      await new Promise((r) => setTimeout(r, 5));
    }
    live.close();

    const kept = fs.readdirSync(backups).sort();
    assert.equal(kept.length, 2);
    assert.equal(path.basename(last.file), kept[1], 'the newest is kept');

    const copy = new DatabaseSync(last.file, { readOnly: true });
    try {
      assert.equal(copy.prepare('SELECT name FROM users').get().name, 'Asha');
    } finally {
      copy.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
