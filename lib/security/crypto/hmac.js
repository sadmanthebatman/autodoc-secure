'use strict';
// HMAC (RFC 2104) and PBKDF2 (RFC 8018), built on our own hash functions.
const { SHA256, SHA1, digest, finish } = require('./hash');

/** Prepares a key once so that many messages can be authenticated quickly. */
function hmacWithKey(algo, key) {
  let k = Buffer.from(key);
  if (k.length > 64) k = digest(algo, k);
  const absorb = (pad) => {
    const block = Buffer.alloc(64, pad);
    k.forEach((byte, i) => { block[i] ^= byte; });
    const state = Int32Array.from(algo.init);
    algo.compress(state, block, 0);
    return state;
  };
  const inner = absorb(0x36);
  const outer = absorb(0x5c);
  return (data) => finish(algo, outer, finish(algo, inner, Buffer.from(data), 64), 64);
}

const hmacSha256 = (key, data) => hmacWithKey(SHA256, key)(data);
const hmacSha1 = (key, data) => hmacWithKey(SHA1, key)(data);

function pbkdf2Sha256(password, salt, iterations, length = 32) {
  const prf = hmacWithKey(SHA256, password);
  const blocks = [];
  for (let i = 1; blocks.length * 32 < length; i++) {
    const index = Buffer.alloc(4);
    index.writeUInt32BE(i);
    let u = prf(Buffer.concat([salt, index]));
    const t = Buffer.from(u);
    for (let n = 1; n < iterations; n++) {
      u = prf(u);
      for (let j = 0; j < 32; j++) t[j] ^= u[j];
    }
    blocks.push(t);
  }
  return Buffer.concat(blocks).subarray(0, length);
}

module.exports = { hmacSha256, hmacSha1, pbkdf2Sha256 };
