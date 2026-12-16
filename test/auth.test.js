'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server/app');
const { openDatabase } = require('../server/db');

let server;
let baseUrl;
let db;

const USER = { name: 'Asha Verma', email: 'Asha@Example.com', password: 'correct horse battery' };

before(async () => {
  db = openDatabase(':memory:');
  const app = createApp({
    db,
    rateLimits: { loginPerEmail: { windowMs: 60_000, max: 3 } },
  });
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

function post(path, body, { cookie, headers = {} } = {}) {
  return fetch(baseUrl + path, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function get(path, cookie) {
  return fetch(baseUrl + path, { redirect: 'manual', headers: cookie ? { Cookie: cookie } : {} });
}

function sessionCookie(res) {
  const header = res.headers.getSetCookie().find((c) => c.startsWith('msk_session='));
  return header && header.split(';')[0];
}

async function signIn(email = USER.email, password = USER.password) {
  const res = await post('/api/auth/login', { email, password });
  assert.equal(res.status, 200);
  return sessionCookie(res);
}

test('sign-up creates the account and signs the user in', async () => {
  const res = await post('/api/auth/signup', USER);
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.user.email, 'asha@example.com');
  assert.equal(body.user.role, 'student');
  assert.equal(body.user.status, 'pending');
  assert.equal(body.user.password_hash, undefined);

  const setCookie = res.headers.getSetCookie().join('\n');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/);

  const me = await (await get('/api/auth/me', sessionCookie(res))).json();
  assert.equal(me.user.name, 'Asha Verma');
});

test('sign-up rejects a duplicate email in any letter case', async () => {
  const res = await post('/api/auth/signup', { ...USER, email: 'ASHA@example.com' });
  assert.equal(res.status, 409);
  assert.equal((await res.json()).error, 'email_taken');
});

test('sign-up validates input', async () => {
  const cases = [
    [{ ...USER, email: 'x1@example.com', name: '  ' }, 'invalid_name'],
    [{ ...USER, email: 'not-an-email' }, 'invalid_email'],
    [{ ...USER, email: 'x2@example.com', password: 'short' }, 'weak_password'],
    [{ ...USER, email: 'x3@example.com', password: 'p'.repeat(129) }, 'weak_password'],
  ];
  for (const [input, error] of cases) {
    const res = await post('/api/auth/signup', input);
    assert.equal(res.status, 400, error);
    assert.equal((await res.json()).error, error);
  }
});

test('login gives the same answer for a wrong password and an unknown email', async () => {
  const wrong = await post('/api/auth/login', { email: USER.email, password: 'nope-nope-nope' });
  const unknown = await post('/api/auth/login', { email: 'nobody@example.com', password: 'whatever123' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await wrong.json(), await unknown.json());
  assert.equal(sessionCookie(wrong), undefined);
});

test('login with the right password works and is case-insensitive on email', async () => {
  const cookie = await signIn('  ASHA@EXAMPLE.COM ');
  const me = await (await get('/api/auth/me', cookie)).json();
  assert.equal(me.user.email, 'asha@example.com');
});

test('course API never exposes module or notes links', async () => {
  const { courses } = await (await get('/api/courses')).json();
  assert.equal(courses.length, 8);
  const raw = JSON.stringify(courses);
  assert.doesNotMatch(raw, /moduleUrl|notesUrl|vercel\.app/);
});

test('course links redirect signed-out users to sign-in', async () => {
  const res = await get('/go/module/electrician-1');
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/login.html?next=%2Fgo%2Fmodule%2Felectrician-1');
});

test('course links wait for approval, then open', async () => {
  const cookie = await signIn();
  const pending = await get('/go/module/electrician-1', cookie);
  assert.equal(pending.headers.get('location'), '/dashboard.html');

  db.prepare("UPDATE users SET status = 'approved' WHERE email = ?").run('asha@example.com');
  const mod = await get('/go/module/electrician-1', cookie);
  assert.equal(mod.status, 302);
  assert.equal(mod.headers.get('location'), 'https://electrician-skilllab.vercel.app');

  const notes = await get('/go/notes/turner-1', cookie);
  assert.equal(notes.headers.get('location'), 'https://medhaskill.vercel.app/Lathe_Machining_Guide.pdf');

  assert.equal((await get('/go/module/no-such-course', cookie)).status, 404);
  assert.equal((await get('/go/other/turner-1', cookie)).status, 404);
});

test('logout ends the session on the server, not just in the browser', async () => {
  const cookie = await signIn();
  const res = await post('/api/auth/logout', {}, { cookie });
  assert.equal(res.status, 200);

  const me = await (await get('/api/auth/me', cookie)).json();
  assert.equal(me.user, null);
  assert.equal((await get('/go/module/electrician-1', cookie)).status, 302);
  assert.match((await get('/go/module/electrician-1', cookie)).headers.get('location'), /^\/login\.html/);
});

test('a forged session cookie is ignored', async () => {
  const me = await (await get('/api/auth/me', 'msk_session=forged-token')).json();
  assert.equal(me.user, null);
});

test('cross-site and non-JSON posts are refused', async () => {
  const crossSite = await post('/api/auth/login', { email: USER.email, password: USER.password }, {
    headers: { Origin: 'https://evil.example' },
  });
  assert.equal(crossSite.status, 403);

  const form = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'email=a%40b.com&password=12345678',
  });
  assert.equal(form.status, 415);

  const badJson = await post('/api/auth/login', '{not json');
  assert.equal(badJson.status, 400);
});

test('repeated failed logins for one email are rate limited', async () => {
  const attempt = () => post('/api/auth/login', { email: 'target@example.com', password: 'guess-guess' });
  for (let i = 0; i < 3; i++) assert.equal((await attempt()).status, 401);
  const limited = await attempt();
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) > 0);
});

test('only site files are served, never server code or data', async () => {
  for (const path of ['/', '/index.html', '/courses.html', '/login.html', '/js/auth.js', '/css/auth.css']) {
    assert.equal((await get(path)).status, 200, path);
  }
  const dashboard = await get('/dashboard.html');
  assert.equal(dashboard.status, 302);
  assert.equal(dashboard.headers.get('location'), '/login.html?next=%2Fdashboard.html');

  for (const path of ['/package.json', '/server/app.js', '/data/medhaskill.db', '/.git/config', '/test/auth.test.js']) {
    assert.equal((await get(path)).status, 404, path);
  }
});

test('pages send security headers', async () => {
  const res = await get('/login.html');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-powered-by'), null);
});
