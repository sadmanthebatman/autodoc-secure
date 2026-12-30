'use strict';
// SHA-256 and SHA-1 as specified in FIPS 180-4.

// SHA-256 constants are the fractional parts of the square and cube roots of the first primes.
const primes = [];
for (let n = 2; primes.length < 64; n++) if (primes.every((p) => n % p)) primes.push(n);

function rootFraction(n, k) {
  // floor(root_k(n) * 2^32) using integer Newton iteration, keeping the low 32 bits.
  const target = BigInt(n) << BigInt(32 * k);
  const K = BigInt(k);
  let x = 1n << 40n;
  for (;;) {
    const y = ((K - 1n) * x + target / x ** (K - 1n)) / K;
    if (y >= x) return Number(x & 0xffffffffn) | 0;
    x = y;
  }
}
const H256 = Int32Array.from(primes.slice(0, 8), (p) => rootFraction(p, 2));
const K256 = Int32Array.from(primes, (p) => rootFraction(p, 3));

const w = new Int32Array(80);

function compress256(h, block, offset) {
  for (let i = 0; i < 16; i++) w[i] = block.readInt32BE(offset + i * 4);
  for (let i = 16; i < 64; i++) {
    const x = w[i - 15];
    const y = w[i - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
  }
  let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const t1 = (k + S1 + ((e & f) ^ (~e & g)) + K256[i] + w[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    k = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += k;
}

function compress1(h, block, offset) {
  for (let i = 0; i < 16; i++) w[i] = block.readInt32BE(offset + i * 4);
  for (let i = 16; i < 80; i++) {
    const x = w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16];
    w[i] = (x << 1) | (x >>> 31);
  }
  let [a, b, c, d, e] = h;
  for (let i = 0; i < 80; i++) {
    let f, k;
    if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
    else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
    else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
    else { f = b ^ c ^ d; k = 0xca62c1d6; }
    const t = (((a << 5) | (a >>> 27)) + f + e + k + w[i]) | 0;
    e = d; d = c; c = (b << 30) | (b >>> 2); b = a; a = t;
  }
  h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e;
}

const SHA256 = { init: H256, compress: compress256, size: 32 };
const SHA1 = {
  init: Int32Array.of(0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0),
  compress: compress1,
  size: 20,
};

/** Finishes a hash from a given state. `before` is the byte count already absorbed. */
function finish(algo, state, data, before = 0) {
  const h = Int32Array.from(state);
  const total = before + data.length;
  const padded = Buffer.alloc(Math.ceil((data.length + 9) / 64) * 64);
  padded.set(data);
  padded[data.length] = 0x80;
  padded.writeBigUInt64BE(BigInt(total) * 8n, padded.length - 8);
  for (let i = 0; i < padded.length; i += 64) algo.compress(h, padded, i);
  const out = Buffer.alloc(algo.size);
  h.forEach((v, i) => out.writeInt32BE(v, i * 4));
  return out;
}

const digest = (algo, data) => finish(algo, algo.init, Buffer.from(data));
const sha256 = (data) => digest(SHA256, data);
const sha1 = (data) => digest(SHA1, data);

module.exports = { SHA256, SHA1, sha256, sha1, digest, finish };
