'use strict';
const { randomBytes, bytesToBig } = require('./bytes');

const mod = (a, m) => { const r = a % m; return r < 0n ? r + m : r; };

/** base^exp mod m, reading the exponent four bits at a time. */
function modPow(base, exp, m) {
  if (m === 1n) return 0n;
  const table = [1n, mod(base, m)];
  for (let i = 2; i < 16; i++) table.push((table[i - 1] * table[1]) % m);
  let result = 1n;
  for (const digit of exp.toString(16)) {
    result = (result * result) % m;
    result = (result * result) % m;
    result = (result * result) % m;
    result = (result * result) % m;
    const d = parseInt(digit, 16);
    if (d) result = (result * table[d]) % m;
  }
  return result;
}

/** Modular inverse using the extended Euclidean algorithm. */
function modInv(a, m) {
  let [r0, r1] = [m, mod(a, m)];
  let [t0, t1] = [0n, 1n];
  while (r1) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [t0, t1] = [t1, t0 - q * t1];
  }
  if (r0 !== 1n) throw new Error('No modular inverse exists');
  return mod(t0, m);
}

/** Uniform random integer in [1, max - 1], by rejection sampling. */
function randomBelow(max) {
  const bits = max.toString(2).length;
  const length = Math.ceil(bits / 8);
  const mask = (1n << BigInt(bits)) - 1n;
  for (;;) {
    const n = bytesToBig(randomBytes(length)) & mask;
    if (n > 0n && n < max) return n;
  }
}

const SMALL_PRIMES = [];
for (let n = 3; SMALL_PRIMES.length < 500; n += 2) {
  if (SMALL_PRIMES.every((p) => n % p)) SMALL_PRIMES.push(n);
}
const SMALL_PRIMES_BIG = SMALL_PRIMES.map(BigInt);

/** Miller-Rabin primality test. A composite passes with probability below 4^-rounds. */
function isProbablePrime(n, rounds = 24) {
  if (n < 2n) return false;
  if (n === 2n) return true;
  if (!(n & 1n)) return false;
  for (const p of SMALL_PRIMES_BIG) {
    if (n === p) return true;
    if (n % p === 0n) return false;
  }
  let d = n - 1n;
  let s = 0;
  while (!(d & 1n)) { d >>= 1n; s++; }
  witness: for (let i = 0; i < rounds; i++) {
    let x = modPow(randomBelow(n - 1n), d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let j = 1; j < s; j++) {
      x = (x * x) % n;
      if (x === n - 1n) continue witness;
    }
    return false;
  }
  return true;
}

function randomPrime(bits) {
  // The top two bits are set so that the product of two primes has full length.
  const top = 3n << BigInt(bits - 2);
  const mask = (1n << BigInt(bits)) - 1n;
  for (;;) {
    const n = (bytesToBig(randomBytes(Math.ceil(bits / 8))) & mask) | top | 1n;
    if (isProbablePrime(n)) return n;
  }
}

module.exports = { mod, modPow, modInv, randomBelow, isProbablePrime, randomPrime };
