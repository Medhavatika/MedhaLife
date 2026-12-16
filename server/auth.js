'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { hashPassword, verifyPassword, getDummyHash } = require('./passwords');
const { createRateLimiter } = require('./rate-limit');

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

  if (!name || name.length > 80 || CONTROL_CHARS.test(name)) return { error: 'invalid_name' };
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) return { error: 'invalid_email' };
  if (password.length < 8 || password.length > 128) return { error: 'weak_password' };
  return { name, email, password };
}

// Blocks cross-site form posts and fetches. The SameSite=Lax cookie already
// stops browsers sending the session on cross-site POSTs; this is a second
// layer: a cross-origin page cannot send a JSON body without a CORS
// preflight, which this server never approves.
function requireSameOriginJson(req, res, next) {
  const origin = req.get('origin');
  if (origin) {
    let originHost = null;
    try {
      originHost = new URL(origin).host;
    } catch {
      // Malformed Origin header: treat as cross-origin.
    }
    if (originHost !== req.host) {
      return res.status(403).json({ error: 'forbidden_origin' });
    }
  }
  if (!req.is('application/json')) {
    return res.status(415).json({ error: 'unsupported_content_type' });
  }
  next();
}

function createAuth(db, { secureCookies = false, limits = {} } = {}) {
  const limitConfig = { ...DEFAULT_LIMITS, ...limits };
  const loginIpLimiter = createRateLimiter(limitConfig.loginPerIp);
  const loginEmailLimiter = createRateLimiter(limitConfig.loginPerEmail);
  const signupIpLimiter = createRateLimiter(limitConfig.signupPerIp);

  const stmt = {
    insertUser: db.prepare(
      'INSERT INTO users (name, email, password_hash, created_at) VALUES (?, ?, ?, ?)'
    ),
    userByEmail: db.prepare('SELECT id, name, email, password_hash FROM users WHERE email = ?'),
    insertSession: db.prepare(
      'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'
    ),
    sessionWithUser: db.prepare(`
      SELECT s.expires_at, u.id, u.name, u.email
      FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
    `),
    extendSession: db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    deleteExpired: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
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

    req.user = { id: row.id, name: row.name, email: row.email };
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

    const passwordHash = await hashPassword(input.password);
    let userId;
    try {
      const result = stmt.insertUser.run(input.name, input.email, passwordHash, Date.now());
      userId = Number(result.lastInsertRowid);
    } catch (err) {
      if (/UNIQUE constraint failed/.test(err.message)) {
        return res.status(409).json({ error: 'email_taken' });
      }
      throw err;
    }

    startSession(res, userId);
    res.status(201).json({ user: { id: userId, name: input.name, email: input.email } });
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
    startSession(res, user.id);
    res.json({ user: { id: user.id, name: user.name, email: user.email } });
  });

  router.post('/logout', requireSameOriginJson, (req, res) => {
    if (req.sessionTokenHash) stmt.deleteSession.run(req.sessionTokenHash);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    res.json({ user: req.user });
  });

  function pruneExpiredSessions() {
    stmt.deleteExpired.run(Date.now());
  }

  return { router, loadUser, pruneExpiredSessions };
}

module.exports = { createAuth, SESSION_COOKIE };
