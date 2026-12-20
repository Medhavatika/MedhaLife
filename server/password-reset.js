'use strict';

const crypto = require('node:crypto');

const RESET_TTL_MS = 24 * 60 * 60 * 1000;

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Issues a one-time reset token for a user and cancels any earlier unused
// ones, so only the newest link works.
function createResetToken(db, userId, createdBy = null) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL').run(userId);
  db.prepare(`
    INSERT INTO password_resets (token_hash, user_id, created_by, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?)`).run(hashToken(token), userId, createdBy, now, now + RESET_TTL_MS);
  return { token, expiresAt: now + RESET_TTL_MS };
}

// The token travels in the URL fragment (#), which browsers never send to
// the server or put in Referer headers, so it stays out of access logs.
function resetUrl(baseUrl, token) {
  return `${baseUrl.replace(/\/+$/, '')}/reset-password.html#token=${token}`;
}

module.exports = { createResetToken, resetUrl, hashToken, RESET_TTL_MS };
