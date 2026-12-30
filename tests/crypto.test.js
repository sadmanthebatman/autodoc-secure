'use strict';
// Checks our algorithms against OpenSSL (through node:crypto) and published test vectors.
// node:crypto is used here only as the reference to compare with, never by the application.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const openssl = require('node:crypto');
const { sha256, sha1 } = require('../lib/security/crypto/hash');
const { hmacSha256, hmacSha1, pbkdf2Sha256 } = require('../lib/security/crypto/hmac');
const { bigToBytes } = require('../lib/security/crypto/bytes');
const { isProbablePrime } = require('../lib/security/crypto/math');
const rsa = require('../lib/security/crypto/rsa');
const ecc = require('../lib/security/crypto/ecc');
const { totpAt, toBase32 } = require('../lib/security/totp');

const b64 = (n, length) => bigToBytes(n, length).toString('base64url');

test('the application code takes only random bytes from node:crypto', () => {
  const root = path.join(__dirname, '../lib/security');
  for (const file of fs.readdirSync(root, { recursive: true }).filter((f) => f.endsWith('.js'))) {
    const code = fs.readFileSync(path.join(root, file), 'utf8');
    const found = code.match(/.*(?:node:crypto|require\('crypto'\)|webcrypto|subtle).*/g) ?? [];
    const allowed = file === path.join('crypto', 'bytes.js') ? ["const { randomBytes } = require('node:crypto');"] : [];
    assert.deepEqual(found, allowed, file);
  }
});

test('SHA-256, SHA-1 and HMAC match OpenSSL for every length around the block edges', () => {
  for (let n = 0; n <= 200; n++) {
    const data = openssl.randomBytes(n);
    const key = openssl.randomBytes(n);
    assert.deepEqual(sha256(data), openssl.createHash('sha256').update(data).digest());
    assert.deepEqual(sha1(data), openssl.createHash('sha1').update(data).digest());
    assert.deepEqual(hmacSha256(key, data), openssl.createHmac('sha256', key).update(data).digest());
    assert.deepEqual(hmacSha1(key, data), openssl.createHmac('sha1', key).update(data).digest());
  }
});

test('PBKDF2 matches OpenSSL', () => {
  const salt = openssl.randomBytes(16);
  assert.deepEqual(pbkdf2Sha256('pässword', salt, 1000, 50), openssl.pbkdf2Sync('pässword', salt, 1000, 50, 'sha256'));
});

test('Miller-Rabin rejects Carmichael numbers and agrees with OpenSSL', () => {
  for (const n of [561n, 1105n, 294409n, 56052361n, 118901521n]) assert.equal(isProbablePrime(n), false);
  const { privateKey: { p, q } } = rsa.generateKeyPair();
  assert.ok(openssl.checkPrimeSync(p) && openssl.checkPrimeSync(q));
});

test('RSA-OAEP works in both directions with OpenSSL', () => {
  const { publicKey: pub, privateKey: k } = rsa.generateKeyPair();
  assert.equal(pub.n.toString(2).length, 2048);
  const jwk = {
    kty: 'RSA', n: b64(pub.n, 256), e: 'AQAB', d: b64(k.d, 256), p: b64(k.p, 128), q: b64(k.q, 128),
    dp: b64(k.dp, 128), dq: b64(k.dq, 128), qi: b64(k.qInv, 128),
  };
  const key = openssl.createPrivateKey({ key: jwk, format: 'jwk' });
  const options = { key, padding: openssl.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' };
  for (const n of [0, 1, 100, 190]) {
    const message = openssl.randomBytes(n);
    assert.deepEqual(openssl.privateDecrypt(options, rsa.encrypt(message, pub)), message);
    assert.deepEqual(rsa.decrypt(openssl.publicEncrypt(options, message), pub, k), message);
  }
});

test('RSA handles long messages, is randomised and rejects damaged data', () => {
  const { publicKey, privateKey } = rsa.generateKeyPair();
  for (const n of [0, 190, 191, 5000]) {
    const message = openssl.randomBytes(n);
    assert.deepEqual(rsa.decrypt(rsa.encrypt(message, publicKey), publicKey, privateKey), message);
  }
  const c = rsa.encrypt(Buffer.from('x'), publicKey);
  assert.notDeepEqual(c, rsa.encrypt(Buffer.from('x'), publicKey));
  c[100] ^= 1;
  assert.throws(() => rsa.decrypt(c, publicKey, privateKey));
});

test('P-256 point arithmetic matches OpenSSL', () => {
  for (let i = 0; i < 20; i++) {
    const ours = ecc.generateKeyPair();
    const theirs = openssl.createECDH('prime256v1');
    theirs.setPrivateKey(bigToBytes(ours.privateKey, 32));
    assert.deepEqual(ecc.encodePoint(ours.publicKey), theirs.getPublicKey(null, 'compressed'));
    const peer = openssl.createECDH('prime256v1');
    peer.generateKeys();
    const shared = ecc.multiply(ours.privateKey, ecc.decodePoint(peer.getPublicKey(null, 'compressed')));
    assert.deepEqual(bigToBytes(shared.x, 32), theirs.computeSecret(peer.getPublicKey()));
  }
});

test('ECC ElGamal handles all lengths, is randomised and needs the right key', () => {
  const { publicKey, privateKey } = ecc.generateKeyPair();
  for (const n of [0, 1, 28, 29, 30, 58, 500]) {
    for (const message of [openssl.randomBytes(n), Buffer.alloc(n), Buffer.alloc(n, 255)]) {
      assert.deepEqual(ecc.decrypt(ecc.encrypt(message, publicKey), privateKey), message);
    }
  }
  const secret = Buffer.from('same text');
  const c = ecc.encrypt(secret, publicKey);
  assert.notDeepEqual(c, ecc.encrypt(secret, publicKey));
  let leaked = false;
  try { leaked = ecc.decrypt(c, ecc.generateKeyPair().privateKey).equals(secret); } catch { /* expected */ }
  assert.equal(leaked, false);
});

test('one-time codes match the RFC 6238 test vectors', () => {
  const secret = toBase32(Buffer.from('12345678901234567890'));
  const vectors = {
    59: '94287082', 1111111109: '07081804', 1111111111: '14050471',
    1234567890: '89005924', 2000000000: '69279037', 20000000000: '65353130',
  };
  for (const [time, code] of Object.entries(vectors)) assert.equal(totpAt(secret, Math.floor(time / 30), 8), code);
});
