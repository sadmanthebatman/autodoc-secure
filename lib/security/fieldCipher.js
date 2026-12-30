'use strict';
// Encrypts database values and protects each one with an HMAC (encrypt-then-MAC).
// Stored form:  v1.<key id>.<mac key id>.<ciphertext>.<hmac>
const { equalBytes } = require('./crypto/bytes');
const { hmacSha256 } = require('./crypto/hmac');
const rsa = require('./crypto/rsa');
const ecc = require('./crypto/ecc');

const CACHE_LIMIT = 2000;
const CACHE_MAX_LENGTH = 20_000; // photos are not worth keeping in memory

class IntegrityError extends Error {
  constructor() {
    super('Data integrity check failed: this value was modified outside the application');
    this.name = 'IntegrityError';
  }
}

class FieldCipher {
  #keys;
  // Remembers values that already passed the HMAC check, in this server's memory only.
  // The entry name is the whole stored value plus its context, so any change is a miss.
  #cache = new Map();

  constructor(keyManager) {
    this.#keys = keyManager;
  }

  /**
   * @param purpose 'profile' (ECC) or 'content' (RSA)
   * @param value   text or a Buffer
   * @param context where the value lives, e.g. "users.email:42". It is covered by the HMAC,
   *                so a value copied into another row or column is rejected.
   */
  encrypt(purpose, value, context) {
    const key = this.#keys.active(purpose);
    const message = Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8');
    const ciphertext = key.algorithm === 'RSA' ? rsa.encrypt(message, key.publicKey) : ecc.encrypt(message, key.publicKey);
    const macKey = this.#keys.active('mac');
    const body = `v1.${key.kid}.${macKey.kid}.${ciphertext.toString('base64url')}`;
    return `${body}.${hmacSha256(macKey.secret, `${context}|${body}`).toString('base64url')}`;
  }

  async decryptBytes(purpose, stored, context) {
    const parts = String(stored).split('.');
    if (parts.length !== 5 || parts[0] !== 'v1') throw new IntegrityError();
    const [, kid, macKid, ciphertext, tag] = parts;
    const macKey = await this.#keys.get(macKid, 'mac');
    const body = parts.slice(0, 4).join('.');
    // The HMAC is checked first, so modified data never reaches the decryption code.
    if (!equalBytes(hmacSha256(macKey.secret, `${context}|${body}`), Buffer.from(tag, 'base64url'))) {
      throw new IntegrityError();
    }
    const key = await this.#keys.get(kid, purpose);
    const bytes = Buffer.from(ciphertext, 'base64url');
    return key.algorithm === 'RSA' ? rsa.decrypt(bytes, key.publicKey, key.privateKey) : ecc.decrypt(bytes, key.privateKey);
  }

  async decrypt(purpose, stored, context) {
    const name = `${purpose}|${context}|${stored}`;
    const known = this.#cache.get(name);
    if (known !== undefined) return known;
    const text = (await this.decryptBytes(purpose, stored, context)).toString('utf8');
    if (name.length <= CACHE_MAX_LENGTH) {
      if (this.#cache.size >= CACHE_LIMIT) this.#cache.delete(this.#cache.keys().next().value);
      this.#cache.set(name, text);
    }
    return text;
  }

  /** After a rotation: returns the value under the newest keys, or null if it is already current. */
  async refresh(purpose, stored, context) {
    const [, kid, macKid] = stored.split('.');
    if (kid === this.#keys.active(purpose).kid && macKid === this.#keys.active('mac').kid) return null;
    return this.encrypt(purpose, await this.decryptBytes(purpose, stored, context), context);
  }

  /** HMAC for values that must stay readable, such as a user's role and status. */
  sign(text) {
    const key = this.#keys.active('mac');
    return `${key.kid}.${hmacSha256(key.secret, `signed|${text}`).toString('base64url')}`;
  }

  async verify(text, signature) {
    const [kid, tag = ''] = String(signature).split('.');
    const key = await this.#keys.get(kid, 'mac');
    if (!equalBytes(hmacSha256(key.secret, `signed|${text}`), Buffer.from(tag, 'base64url'))) throw new IntegrityError();
  }

  /** Keyed fingerprint of an email, for the UNIQUE column that login searches. */
  emailIndex(email) {
    return hmacSha256(this.#keys.active('index').secret, email.trim().toLowerCase()).toString('base64url');
  }
}

module.exports = { FieldCipher, IntegrityError };
