'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { hashPassword, verifyPassword, getDummyHash } = require('./passwords');
const { createRateLimiter } = require('./rate-limit');
const { hashToken: hashResetToken } = require('./password-reset');

const SESSION_COOKIE = 'msk_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHARS = /[\u0000-\u001F\u007F]/;

const DEFAULT_LIMITS = {
  loginPerIp: { windowMs: 15 * 60 * 1000, max: 30 },
  loginPerEmail: { windowMs: 15 * 60 * 1000, max: 8 },
  signupPerIp: { windowMs: 60 * 60 * 1000, max: 10 },
};

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function readCookie(req, name) {
  const header = req.headers.cookie;
  if (!header) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1 || part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function validateSignup(body) {
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  // Admin accounts are never created through sign-up; see server/make-admin.js.
  const role = body.role === undefined ? 'student' : body.role;
  const teacherId = body.teacherId == null ? null : Number(body.teacherId);

  if (!name || name.length > 80 || CONTROL_CHARS.test(name)) return { error: 'invalid_name' };
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return { error: 'invalid_email' };
  if (password.length < 8 || password.length > 128) return { error: 'weak_password' };
  if (role !== 'student' && role !== 'teacher') return { error: 'invalid_role' };
  if (teacherId !== null && !(Number.isInteger(teacherId) && teacherId > 0)) {
    return { error: 'invalid_teacher' };
  }
  return { name, email, password, role, teacherId: role === 'student' ? teacherId : null };
}

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    teacher: row.teacher_id ? { id: row.teacher_id, name: row.teacher_name } : null,
  };
}

// For JSON APIs. loadUser must have run first.
function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'not_signed_in' });
  next();
}

// The user must hold one of these roles and be approved in it.
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'not_signed_in' });
    if (!roles.includes(req.user.role) || req.user.status !== 'approved') {
      return res.status(403).json({ error: 'forbidden' });
    }
    next();
  };
}

// Blocks cross-site form posts and fetches. The SameSite=Lax cookie already
// stops browsers sending the session on cross-site POSTs; this is a second
// layer: a cross-origin page cannot send a JSON body without a CORS
// preflight, which this server never approves.
//
// The site's own origin is recognised from the Host header, or from
// PUBLIC_URL when a proxy rewrites Host before it reaches this server.
function requireSameOriginJson(req, res, next) {
  const origin = req.get('origin');
  if (origin) {
    let parsed = null;
    try {
      parsed = new URL(origin);
    } catch {
      // Malformed Origin header: treat as cross-origin.
    }
    const sameHost = parsed && parsed.host === req.host;
    const publicOrigin = req.app.locals.publicOrigin;
    if (!sameHost && !(parsed && publicOrigin && parsed.origin === publicOrigin)) {
      return res.status(403).json({ error: 'forbidden_origin' });
    }
  }
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'unsupported_content_type' });
  }
  next();
}

function createAuth(db, { activity, secureCookies = false, limits = {} } = {}) {
  const limitConfig = { ...DEFAULT_LIMITS, ...limits };
  const loginIpLimiter = createRateLimiter(limitConfig.loginPerIp);
  const loginEmailLimiter = createRateLimiter(limitConfig.loginPerEmail);
  const signupIpLimiter = createRateLimiter(limitConfig.signupPerIp);
  const resetIpLimiter = createRateLimiter(limitConfig.loginPerIp);

  const stmt = {
    userPasswordHash: db.prepare('SELECT password_hash FROM users WHERE id = ?'),
    setPassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
    deleteUserSessions: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
    deleteOtherSessions: db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash != ?'),
    validReset: db.prepare(
      'SELECT user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?'
    ),
    // Claims the token atomically, so two requests racing with the same
    // link cannot both succeed.
    claimReset: db.prepare(
      'UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?'
    ),
    cancelResets: db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL'),
    userById: db.prepare(`
      SELECT u.id, u.name, u.email, u.role, u.status, u.teacher_id, t.name AS teacher_name
      FROM users u LEFT JOIN users t ON t.id = u.teacher_id
      WHERE u.id = ?
    `),
    insertUser: db.prepare(`
      INSERT INTO users (name, email, password_hash, role, status, teacher_id, created_at)
      VALUES (?, ?, ?, ?, 'pending', ?, ?)
    `),
    approvedTeacher: db.prepare(
      "SELECT id, name FROM users WHERE id = ? AND role = 'teacher' AND status = 'approved'"
    ),
    userByEmail: db.prepare(`
      SELECT u.id, u.name, u.email, u.password_hash, u.role, u.status, u.teacher_id,
             t.name AS teacher_name
      FROM users u LEFT JOIN users t ON t.id = u.teacher_id
      WHERE u.email = ?
    `),
    insertSession: db.prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
    ),
    // Role and status are read on every request, so an approval or a
    // revocation takes effect immediately, without signing in again.
    sessionWithUser: db.prepare(`
      SELECT s.expires_at, u.id, u.name, u.email, u.role, u.status, u.teacher_id,
             t.name AS teacher_name
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN users t ON t.id = u.teacher_id
      WHERE s.token_hash = ?
    `),
    extendSession: db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
  };

  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: secureCookies,
    path: '/',
  };

  function setSessionCookie(res, token) {
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: SESSION_TTL_MS });
  }

  function clearSessionCookie(res) {
    res.clearCookie(SESSION_COOKIE, cookieOptions);
  }

  // Always issues a brand-new token on sign-in, so a session id planted
  // before login can never become an authenticated one.
  function startSession(res, userId) {
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    stmt.insertSession.run(hashToken(token), userId, now, now + SESSION_TTL_MS);
    setSessionCookie(res, token);
  }

  function loadUser(req, res, next) {
    req.user = null;
    const token = readCookie(req, SESSION_COOKIE);
    if (!token) return next();

    const tokenHash = hashToken(token);
    const row = stmt.sessionWithUser.get(tokenHash);
    const now = Date.now();

    if (!row || row.expires_at <= now) {
      if (row) stmt.deleteSession.run(tokenHash);
      clearSessionCookie(res);
      return next();
    }

    // Sliding expiry: active users stay signed in, idle sessions lapse.
    if (row.expires_at - now < SESSION_TTL_MS / 2) {
      stmt.extendSession.run(now + SESSION_TTL_MS, tokenHash);
      setSessionCookie(res, token);
    }

    req.user = publicUser(row);
    req.sessionTokenHash = tokenHash;
    next();
  }

  function tooManyRequests(res, retryAfter) {
    res.set('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'too_many_requests' });
  }

  const router = express.Router();

  router.post('/signup', requireSameOriginJson, async (req, res) => {
    const retryAfter = signupIpLimiter.consume(req.ip);
    if (retryAfter) return tooManyRequests(res, retryAfter);

    const input = validateSignup(req.body ?? {});
    if (input.error) return res.status(400).json({ error: input.error });

    // A student may pick only a teacher an admin has approved. With no
    // teacher, an admin reviews the account instead.
    const teacher = input.teacherId === null ? null : stmt.approvedTeacher.get(input.teacherId);
    if (input.teacherId !== null && !teacher) {
      return res.status(400).json({ error: 'invalid_teacher' });
    }

    const passwordHash = await hashPassword(input.password);
    let userId;
    try {
      const result = stmt.insertUser.run(
        input.name, input.email, passwordHash, input.role, input.teacherId, Date.now()
      );
      userId = Number(result.lastInsertRowid);
    } catch (err) {
      if (/UNIQUE constraint failed/.test(err.message)) {
        return res.status(409).json({ error: 'email_taken' });
      }
      throw err;
    }

    activity.log(userId, 'signup');
    startSession(res, userId);
    res.status(201).json({
      user: publicUser({
        id: userId,
        name: input.name,
        email: input.email,
        role: input.role,
        status: 'pending',
        teacher_id: teacher?.id ?? null,
        teacher_name: teacher?.name,
      }),
    });
  });

  router.post('/login', requireSameOriginJson, async (req, res) => {
    const body = req.body ?? {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!email || !password || email.length > 254 || password.length > 128) {
      return res.status(401).json({ error: 'invalid_credentials' });
    }

    const retryAfter = Math.max(
      loginIpLimiter.consume(req.ip),
      loginEmailLimiter.consume(email)
    );
    if (retryAfter) return tooManyRequests(res, retryAfter);

    const user = stmt.userByEmail.get(email);
    const passwordOk = user
      ? await verifyPassword(password, user.password_hash)
      : (await verifyPassword(password, await getDummyHash()), false);

    if (!passwordOk) {
      // Same answer for unknown email and wrong password.
      return res.status(401).json({ error: 'invalid_credentials' });
    }

    loginEmailLimiter.reset(email);
    activity.log(user.id, 'login');
    startSession(res, user.id);
    res.json({ user: publicUser(user) });
  });

  router.post('/logout', requireSameOriginJson, (req, res) => {
    if (req.sessionTokenHash) stmt.deleteSession.run(req.sessionTokenHash);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    res.json({ user: req.user });
  });

  // Sets a new password from a one-time link issued by a teacher or admin.
  // Every existing session for the account is ended, then the user is
  // signed in here.
  router.post('/reset-password', requireSameOriginJson, async (req, res) => {
    const retryAfter = resetIpLimiter.consume(req.ip);
    if (retryAfter) return tooManyRequests(res, retryAfter);

    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'weak_password' });
    }

    const tokenHash = hashResetToken(token);
    if (!token || !stmt.validReset.get(tokenHash, Date.now())) {
      return res.status(400).json({ error: 'invalid_token' });
    }

    const passwordHash = await hashPassword(password);
    const now = Date.now();
    let userId;
    db.exec('BEGIN');
    try {
      const reset = stmt.validReset.get(tokenHash, now);
      if (!reset || stmt.claimReset.run(now, tokenHash, now).changes !== 1) {
        db.exec('ROLLBACK');
        return res.status(400).json({ error: 'invalid_token' });
      }
      userId = reset.user_id;
      stmt.setPassword.run(passwordHash, userId);
      stmt.cancelResets.run(userId);
      stmt.deleteUserSessions.run(userId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    activity.log(userId, 'login');
    startSession(res, userId);
    res.json({ user: publicUser(stmt.userById.get(userId)) });
  });

  // Signed-in users change their own password. Other devices are signed
  // out; this one stays signed in.
  router.post('/change-password', requireSameOriginJson, async (req, res) => {
    if (!req.user) return res.status(401).json({ error: 'not_signed_in' });

    const current = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const next = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (next.length < 8 || next.length > 128) return res.status(400).json({ error: 'weak_password' });

    // Shares the sign-in limit, so a stolen session cannot be used to
    // guess the current password quickly.
    const retryAfter = loginEmailLimiter.consume(req.user.email);
    if (retryAfter) return tooManyRequests(res, retryAfter);

    const { password_hash: stored } = stmt.userPasswordHash.get(req.user.id);
    if (!current || current.length > 128 || !(await verifyPassword(current, stored))) {
      return res.status(400).json({ error: 'wrong_password' });
    }

    stmt.setPassword.run(await hashPassword(next), req.user.id);
    stmt.deleteOtherSessions.run(req.user.id, req.sessionTokenHash);
    stmt.cancelResets.run(req.user.id);
    loginEmailLimiter.reset(req.user.email);
    res.json({ ok: true });
  });

  return { router, loadUser };
}

module.exports = {
  createAuth,
  requireUser,
  requireRole,
  requireSameOriginJson,
  SESSION_COOKIE,
};
