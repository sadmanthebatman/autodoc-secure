'use strict';
const { randomBytes, equalBytes } = require('./crypto/bytes');
const { pbkdf2Sha256 } = require('./crypto/hmac');

// OWASP guidance for PBKDF2-HMAC-SHA256. Takes about a second, which slows down password guessing.
const ITERATIONS = 600_000;

/** Returns "pbkdf2-sha256$iterations$salt$hash". Every password gets its own random salt. */
function hashPassword(password, iterations = ITERATIONS) {
  const salt = randomBytes(16);
  const hash = pbkdf2Sha256(password.normalize('NFKC'), salt, iterations);
  return ['pbkdf2-sha256', iterations, salt.toString('base64url'), hash.toString('base64url')].join('$');
}

function verifyPassword(password, stored) {
  const [scheme, iterations, salt, hash] = stored.split('$');
  if (scheme !== 'pbkdf2-sha256') return false;
  const actual = pbkdf2Sha256(password.normalize('NFKC'), Buffer.from(salt, 'base64url'), Number(iterations));
  return equalBytes(actual, Buffer.from(hash, 'base64url'));
}

module.exports = { hashPassword, verifyPassword };
