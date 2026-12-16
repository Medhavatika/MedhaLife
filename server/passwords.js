'use strict';

const crypto = require('node:crypto');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);

// One of OWASP's recommended scrypt settings (32 MiB of memory per hash).
// The parameters are stored with each hash, so they can be raised later
// without breaking existing accounts.
const DEFAULT_PARAMS = { N: 2 ** 15, r: 8, p: 3 };
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

function derive(password, salt, { N, r, p }, keyLength) {
  // NFC so the same Devanagari password typed on different keyboards matches.
  return scrypt(password.normalize('NFC'), salt, keyLength, {
    N,
    r,
    p,
    maxmem: 256 * N * r,
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_LENGTH);
  const key = await derive(password, salt, DEFAULT_PARAMS, KEY_LENGTH);
  const { N, r, p } = DEFAULT_PARAMS;
  return ['scrypt', N, r, p, salt.toString('base64'), key.toString('base64')].join('$');
}

async function verifyPassword(password, stored) {
  const parts = String(stored).split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;

  const [, N, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await derive(
    password,
    Buffer.from(saltB64, 'base64'),
    { N: Number(N), r: Number(r), p: Number(p) },
    expected.length
  );
  return crypto.timingSafeEqual(key, expected);
}

// Login checks an unknown email against this throwaway hash, so a wrong
// email takes as long as a wrong password and response time does not
// reveal which emails have accounts.
let dummyHash;
function getDummyHash() {
  dummyHash ??= hashPassword(crypto.randomBytes(32).toString('hex'));
  return dummyHash;
}

module.exports = { hashPassword, verifyPassword, getDummyHash };
