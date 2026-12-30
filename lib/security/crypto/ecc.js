'use strict';
// Elliptic-curve ElGamal on NIST P-256.
//
// The message is turned into curve points and encrypted directly:
//   C1 = k*G,  C2 = M + k*Q        decrypt:  M = C2 - d*C1
// ECIES is deliberately not used, because it encrypts the data with a symmetric cipher.
const { bytesToBig, bigToBytes } = require('./bytes');
const { mod, modPow, modInv, randomBelow } = require('./math');

const P = 0xffffffff00000001000000000000000000000000ffffffffffffffffffffffffn;
const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
const A = P - 3n;
const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
const G = {
  x: 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n,
  y: 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n,
};
const POINT = 33; // compressed point length
const DATA = 29; // message bytes carried by one point

const curveRhs = (x) => mod(x * x * x + A * x + B, P);
const isOnCurve = ({ x, y }) => x >= 0n && x < P && y >= 0n && y < P && mod(y * y, P) === curveRhs(x);

/** Square root mod P (P = 3 mod 4), or null when x is not on the curve. */
function solveY(x) {
  const rhs = curveRhs(x);
  const y = modPow(rhs, (P + 1n) / 4n, P);
  return (y * y) % P === rhs ? y : null;
}

// Jacobian coordinates [X, Y, Z] stand for (X/Z^2, Y/Z^3) and avoid slow divisions.
const INFINITY = [1n, 1n, 0n];
const toJacobian = ({ x, y }) => [x, y, 1n];

function toAffine([X, Y, Z]) {
  if (Z === 0n) throw new Error('Point at infinity');
  const zi = modInv(Z, P);
  const zi2 = (zi * zi) % P;
  return { x: (X * zi2) % P, y: (((Y * zi2) % P) * zi) % P };
}

function double([X, Y, Z]) {
  if (Z === 0n || Y === 0n) return INFINITY;
  const zz = (Z * Z) % P;
  const yy = (Y * Y) % P;
  const s = (4n * X * yy) % P;
  const m = mod(3n * (X - zz) * (X + zz), P); // valid because A = -3
  const x3 = mod(m * m - 2n * s, P);
  return [x3, mod(m * (s - x3) - 8n * yy * yy, P), (2n * Y * Z) % P];
}

function add(p, q) {
  if (p[2] === 0n) return q;
  if (q[2] === 0n) return p;
  const [X1, Y1, Z1] = p;
  const [X2, Y2, Z2] = q;
  const z1z1 = (Z1 * Z1) % P;
  const z2z2 = (Z2 * Z2) % P;
  const u1 = (X1 * z2z2) % P;
  const u2 = (X2 * z1z1) % P;
  const s1 = (((Y1 * Z2) % P) * z2z2) % P;
  const s2 = (((Y2 * Z1) % P) * z1z1) % P;
  if (u1 === u2) return s1 === s2 ? double(p) : INFINITY;
  const h = mod(u2 - u1, P);
  const r = mod(s2 - s1, P);
  const hh = (h * h) % P;
  const hhh = (h * hh) % P;
  const v = (u1 * hh) % P;
  const x3 = mod(r * r - hhh - 2n * v, P);
  return [x3, mod(r * (v - x3) - s1 * hhh, P), (((Z1 * Z2) % P) * h) % P];
}

function multiplyJacobian(k, point) {
  const table = [INFINITY, toJacobian(point)];
  for (let i = 2; i < 16; i++) table.push(add(table[i - 1], table[1]));
  let result = INFINITY;
  for (const digit of k.toString(16)) {
    for (let i = 0; i < 4; i++) result = double(result);
    result = add(result, table[parseInt(digit, 16)]);
  }
  return result;
}
const multiply = (k, point) => toAffine(multiplyJacobian(k, point));

const encodePoint = ({ x, y }) => Buffer.concat([Buffer.of(y & 1n ? 3 : 2), bigToBytes(x, 32)]);

function decodePoint(bytes) {
  const x = bytesToBig(bytes.subarray(1));
  const y = bytes.length === POINT && (bytes[0] === 2 || bytes[0] === 3) && x < P ? solveY(x) : null;
  if (y === null) throw new Error('Invalid curve point');
  return { x, y: Number(y & 1n) === (bytes[0] & 1) ? y : P - y };
}

/** Koblitz encoding: x = 0 | length | 29 data bytes | counter, trying counters until x is on the curve. */
function messageToPoint(chunk) {
  const buf = Buffer.alloc(32);
  buf[1] = chunk.length;
  buf.set(chunk, 2);
  for (let counter = 0; counter < 256; counter++) {
    buf[31] = counter;
    const x = bytesToBig(buf);
    const y = solveY(x);
    if (y !== null) return { x, y };
  }
  throw new Error('Could not encode message as a point'); // probability about 2^-256
}

function pointToMessage({ x }) {
  const buf = bigToBytes(x, 32);
  if (buf[0] !== 0 || buf[1] > DATA) throw new Error('ECC decryption failed');
  return buf.subarray(2, 2 + buf[1]);
}

const publicFromPrivate = (d) => multiply(d, G);

function generateKeyPair() {
  const privateKey = randomBelow(N);
  return { privateKey, publicKey: publicFromPrivate(privateKey) };
}

function encrypt(message, publicKey) {
  if (!isOnCurve(publicKey)) throw new Error('Invalid public key');
  const parts = [];
  for (let i = 0; i === 0 || i < message.length; i += DATA) {
    const M = messageToPoint(message.subarray(i, i + DATA));
    const k = randomBelow(N); // a fresh secret for every block
    const c1 = multiply(k, G);
    const c2 = toAffine(add(toJacobian(M), multiplyJacobian(k, publicKey)));
    parts.push(encodePoint(c1), encodePoint(c2));
  }
  return Buffer.concat(parts);
}

function decrypt(ciphertext, privateKey) {
  if (!ciphertext.length || ciphertext.length % (2 * POINT)) throw new Error('ECC decryption failed');
  const parts = [];
  for (let i = 0; i < ciphertext.length; i += 2 * POINT) {
    const c1 = decodePoint(ciphertext.subarray(i, i + POINT));
    const c2 = decodePoint(ciphertext.subarray(i + POINT, i + 2 * POINT));
    const [X, Y, Z] = multiplyJacobian(privateKey, c1);
    parts.push(pointToMessage(toAffine(add(toJacobian(c2), [X, mod(-Y, P), Z]))));
  }
  return Buffer.concat(parts);
}

module.exports = {
  generateKeyPair, publicFromPrivate, encrypt, decrypt, encodePoint, decodePoint, multiply, isOnCurve, G, N,
};
