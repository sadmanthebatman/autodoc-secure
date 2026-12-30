'use strict';
// The operating system's random generator is the only thing taken from Node.
// Randomness has to come from hardware/OS entropy; it is not an encryption function.
const { randomBytes } = require('node:crypto');

const bytesToBig = (b) => (b.length ? BigInt('0x' + Buffer.from(b).toString('hex')) : 0n);

function bigToBytes(n, length) {
  const hex = n.toString(16).padStart(length * 2, '0');
  if (hex.length > length * 2) throw new Error('Number does not fit in the requested length');
  return Buffer.from(hex, 'hex');
}

/** Compares every byte, so timing does not reveal where two values differ. */
function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

module.exports = { randomBytes, bytesToBig, bigToBytes, equalBytes };
