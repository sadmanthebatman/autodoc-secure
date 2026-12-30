'use strict';
// RSA-2048 with OAEP padding (RFC 8017), SHA-256 and MGF1.
const { randomBytes, bytesToBig, bigToBytes, equalBytes } = require('./bytes');
const { modPow, modInv, mod, randomPrime } = require('./math');
const { sha256 } = require('./hash');

const E = 65537n;
const HASH = 32;
const EMPTY_LABEL_HASH = sha256('');

function fromPrimes(p, q) {
  const n = p * q;
  const d = modInv(E, (p - 1n) * (q - 1n));
  return {
    publicKey: { n, e: E, size: Math.ceil(n.toString(2).length / 8) },
    privateKey: { p, q, d, dp: d % (p - 1n), dq: d % (q - 1n), qInv: modInv(q, p) },
  };
}

function generateKeyPair(bits = 2048) {
  for (;;) {
    const p = randomPrime(bits / 2);
    const q = randomPrime(bits / 2);
    if (p === q || (p - 1n) % E === 0n || (q - 1n) % E === 0n) continue;
    return fromPrimes(p, q);
  }
}

function mgf1(seed, length) {
  const parts = [];
  for (let i = 0; parts.length * HASH < length; i++) {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(i);
    parts.push(sha256(Buffer.concat([seed, counter])));
  }
  return Buffer.concat(parts).subarray(0, length);
}

const xor = (a, b) => Buffer.from(a.map((byte, i) => byte ^ b[i]));
const maxBlock = (pub) => pub.size - 2 * HASH - 2;

function encryptBlock(message, pub) {
  const db = Buffer.concat([
    EMPTY_LABEL_HASH, Buffer.alloc(maxBlock(pub) - message.length), Buffer.of(1), message,
  ]);
  const seed = randomBytes(HASH);
  const maskedDb = xor(db, mgf1(seed, db.length));
  const maskedSeed = xor(seed, mgf1(maskedDb, HASH));
  const m = bytesToBig(Buffer.concat([Buffer.of(0), maskedSeed, maskedDb]));
  return bigToBytes(modPow(m, pub.e, pub.n), pub.size);
}

function decryptBlock(block, pub, priv) {
  const c = bytesToBig(block);
  if (c >= pub.n) throw new Error('RSA decryption failed');
  // Chinese Remainder Theorem: two half-size powers instead of one full-size power.
  const m1 = modPow(c % priv.p, priv.dp, priv.p);
  const m2 = modPow(c % priv.q, priv.dq, priv.q);
  const m = m2 + mod((m1 - m2) * priv.qInv, priv.p) * priv.q;

  const em = bigToBytes(m, pub.size);
  const maskedSeed = em.subarray(1, 1 + HASH);
  const maskedDb = em.subarray(1 + HASH);
  const seed = xor(maskedSeed, mgf1(maskedDb, HASH));
  const db = xor(maskedDb, mgf1(seed, maskedDb.length));
  const separator = db.indexOf(1, HASH);
  const valid = em[0] === 0
    && equalBytes(db.subarray(0, HASH), EMPTY_LABEL_HASH)
    && separator !== -1
    && db.subarray(HASH, separator).every((byte) => byte === 0);
  if (!valid) throw new Error('RSA decryption failed');
  return db.subarray(separator + 1);
}

/** Long messages are split into blocks, each encrypted with RSA itself. */
function encrypt(message, pub) {
  const size = maxBlock(pub);
  const blocks = [];
  for (let i = 0; i === 0 || i < message.length; i += size) {
    blocks.push(encryptBlock(message.subarray(i, i + size), pub));
  }
  return Buffer.concat(blocks);
}

function decrypt(ciphertext, pub, priv) {
  if (!ciphertext.length || ciphertext.length % pub.size) throw new Error('RSA decryption failed');
  const blocks = [];
  for (let i = 0; i < ciphertext.length; i += pub.size) {
    blocks.push(decryptBlock(ciphertext.subarray(i, i + pub.size), pub, priv));
  }
  return Buffer.concat(blocks);
}

module.exports = { generateKeyPair, fromPrimes, encrypt, decrypt };
