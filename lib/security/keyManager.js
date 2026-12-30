'use strict';
// Key Management Module: generation, distribution, encrypted storage and rotation.
//
// Private keys are stored in the database only after being encrypted with the master ECC key.
// The master private key lives in the server's environment (MASTER_KEY), never in the database.
const { randomBytes, bytesToBig, bigToBytes, equalBytes } = require('./crypto/bytes');
const { hmacSha256 } = require('./crypto/hmac');
const rsa = require('./crypto/rsa');
const ecc = require('./crypto/ecc');

const PURPOSES = {
  profile: 'ECC', // user information: name, email, phone, 2FA secret
  content: 'RSA', // posts: repair requests, vehicles, quotes, bookings, messages, invoices, reviews, photos
  mac: 'HMAC', // integrity tags
  index: 'HMAC', // blind index, so an encrypted email can still be looked up
};
const ROTATABLE = ['profile', 'content', 'mac'];

const algorithms = {
  ECC: {
    generate() {
      const { privateKey, publicKey } = ecc.generateKeyPair();
      return { secret: bigToBytes(privateKey, 32), publicText: ecc.encodePoint(publicKey).toString('base64url') };
    },
    load(secret) {
      const privateKey = bytesToBig(secret);
      return { privateKey, publicKey: ecc.publicFromPrivate(privateKey) };
    },
  },
  RSA: {
    generate() {
      const { privateKey: { p, q }, publicKey } = rsa.generateKeyPair(2048);
      return {
        secret: Buffer.concat([bigToBytes(p, 128), bigToBytes(q, 128)]),
        publicText: bigToBytes(publicKey.n, 256).toString('base64url'),
      };
    },
    load: (secret) => rsa.fromPrimes(bytesToBig(secret.subarray(0, 128)), bytesToBig(secret.subarray(128))),
  },
  HMAC: {
    generate: () => ({ secret: randomBytes(32), publicText: null }),
    load: (secret) => ({ secret }),
  },
};

const generateMasterKey = () => bigToBytes(ecc.generateKeyPair().privateKey, 32).toString('hex');

class KeyManager {
  #master;
  #recordMacKey;
  #store;
  #keys = new Map(); // kid -> unlocked key
  #active = new Map(); // purpose -> kid

  /** @param store object with list(), insert(record) and rotate(record); see stores.js */
  constructor({ store, masterKey }) {
    if (!/^[0-9a-f]{64}$/i.test(masterKey ?? '')) {
      throw new Error('MASTER_KEY must be 64 hex characters. Create one with: npm run master-key');
    }
    const privateKey = BigInt('0x' + masterKey);
    if (privateKey === 0n || privateKey >= ecc.N) throw new Error('MASTER_KEY is out of range');
    this.#master = { privateKey, publicKey: ecc.publicFromPrivate(privateKey) };
    this.#recordMacKey = hmacSha256(Buffer.from(masterKey, 'hex'), 'autodoc key-record integrity');
    this.#store = store;
  }

  /** Loads all keys and creates any that do not exist yet. Call once when the server starts. */
  async init() {
    await this.reload();
    for (const purpose of Object.keys(PURPOSES)) {
      if (!this.#active.has(purpose)) await this.#store.insert(this.#newRecord(purpose));
    }
    await this.reload(); // another server may have created a key first, so trust the store
    return this;
  }

  async reload() {
    for (const record of await this.#store.list()) {
      if (!this.#keys.has(record.kid)) this.#keys.set(record.kid, this.#unlock(record));
      if (record.status === 'active') this.#active.set(record.purpose, record.kid);
    }
  }

  #recordMac(r) {
    return hmacSha256(this.#recordMacKey, [r.kid, r.purpose, r.algorithm, r.publicKey ?? '', r.wrappedSecret].join('|'));
  }

  #newRecord(purpose) {
    const algorithm = PURPOSES[purpose];
    const { secret, publicText } = algorithms[algorithm].generate();
    const record = {
      kid: `${purpose}-${randomBytes(6).toString('hex')}`,
      purpose,
      algorithm,
      publicKey: publicText,
      wrappedSecret: ecc.encrypt(secret, this.#master.publicKey).toString('base64url'),
      status: 'active',
    };
    record.recordMac = this.#recordMac(record).toString('base64url');
    return record;
  }

  #unlock(record) {
    if (!equalBytes(this.#recordMac(record), Buffer.from(record.recordMac, 'base64url'))) {
      throw new Error(`Key ${record.kid} was modified, or MASTER_KEY is wrong`);
    }
    const secret = ecc.decrypt(Buffer.from(record.wrappedSecret, 'base64url'), this.#master.privateKey);
    const { kid, purpose, algorithm, publicKey } = record;
    return { kid, purpose, algorithm, publicText: publicKey, ...algorithms[algorithm].load(secret) };
  }

  active(purpose) {
    return this.#keys.get(this.#active.get(purpose));
  }

  /** Finds a key by id for a given purpose. Retired keys stay available for reading old data. */
  async get(kid, purpose) {
    if (!this.#keys.has(kid)) await this.reload(); // may have been rotated by another server
    const key = this.#keys.get(kid);
    if (!key || key.purpose !== purpose) throw new Error('Unknown key');
    return key;
  }

  /** Makes a new active key. Old data stays readable, and reencryptAll() moves it to the new key. */
  async rotate(purpose) {
    if (!ROTATABLE.includes(purpose)) throw new Error(`Cannot rotate "${purpose}"`);
    const record = this.#newRecord(purpose);
    await this.#store.rotate(record);
    await this.reload();
    return record.kid;
  }

  /** Key list for the admin page. It contains no secrets, not even encrypted ones. */
  async history() {
    return (await this.#store.list()).map(({ kid, purpose, algorithm, status, createdAt }) => ({ kid, purpose, algorithm, status, createdAt }));
  }

  /** Key distribution: only public keys ever leave the server. */
  publicKeys() {
    return ['profile', 'content'].map((purpose) => {
      const { kid, algorithm, publicText } = this.active(purpose);
      return { kid, purpose, algorithm, publicKey: publicText };
    });
  }
}

module.exports = { KeyManager, generateMasterKey };
