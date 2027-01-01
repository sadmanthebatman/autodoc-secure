'use strict';
// Time-based one-time codes (RFC 6238) for Google Authenticator and similar apps.
// Those apps expect HMAC-SHA1, so SHA-1 is used here and nowhere else.
const { randomBytes, equalBytes } = require('./crypto/bytes');
const { hmacSha1 } = require('./crypto/hmac');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;

function toBase32(bytes) {
  const bits = [...bytes].map((b) => b.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{1,5}/g).map((g) => ALPHABET[parseInt(g.padEnd(5, '0'), 2)]).join('');
}

function fromBase32(text) {
  const bits = [...text].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
}

const generateTotpSecret = () => toBase32(randomBytes(20));

function totpAt(secret, step, digits = 6) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = hmacSha1(fromBase32(secret), counter);
  const code = mac.readUInt32BE(mac[19] & 15) & 0x7fffffff;
  return String(code % 10 ** digits).padStart(digits, '0');
}

/**
 * Returns the time step that matched, or null. Save it with the user and pass it back
 * as `lastStep` next time, so that a code can never be used twice.
 */
function verifyTotp(secret, code, { lastStep = 0, now = Date.now() } = {}) {
  const current = Math.floor(now / 1000 / STEP_SECONDS);
  for (const step of [current, current - 1, current + 1]) {
    if (step > lastStep && equalBytes(Buffer.from(totpAt(secret, step)), Buffer.from(String(code)))) return step;
  }
  return null;
}

/**
 * For a code that did not work during setup: finds out whether the phone's clock is wrong.
 * Returns the difference in minutes (positive when the phone is ahead), or null.
 * Use it only during setup, when the user can see the secret anyway. Later it would help an attacker guess.
 */
function clockDifference(secret, code, now = Date.now()) {
  const current = Math.floor(now / 1000 / STEP_SECONDS);
  const halfDay = (12 * 60 * 60) / STEP_SECONDS;
  for (let distance = 2; distance <= halfDay; distance++) {
    for (const offset of [distance, -distance]) {
      if (totpAt(secret, current + offset) === String(code)) return (offset * STEP_SECONDS) / 60;
    }
  }
  return null;
}

/** The link to show as a QR code when the user sets up two-step login. */
function totpUri(secret, account, issuer = 'AutoDoc') {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
}

module.exports = { generateTotpSecret, verifyTotp, clockDifference, totpUri, totpAt, toBase32 };
