'use strict';
// Server-side sessions. The browser holds a random token; the database holds only its hash,
// so a leaked database cannot be used to take over anyone's session.
const { randomBytes } = require('./crypto/bytes');
const { sha256 } = require('./crypto/hash');

const MINUTE = 60_000;
const LIMITS = {
  pending_2fa: { idle: 5 * MINUTE, total: 5 * MINUTE },
  full: { idle: 30 * MINUTE, total: 8 * 60 * MINUTE },
};
const hash = (text) => sha256(text).toString('base64url');

class SessionManager {
  #store;
  #now;

  /** @param store object with insert, find, touch, remove and removeForUser; see stores.js */
  constructor({ store, now = Date.now }) {
    this.#store = store;
    this.#now = now;
  }

  /** stage is 'pending_2fa' after the password step, and 'full' after the code is verified. */
  async create(userId, stage, userAgent = '') {
    const token = randomBytes(32).toString('base64url');
    const now = this.#now();
    await this.#store.insert({
      tokenHash: hash(token), userId: String(userId), stage, agentHash: hash(userAgent),
      lastSeen: now, expiresAt: now + LIMITS[stage].total,
    });
    return token;
  }

  /** Returns { userId } or null. A token used from a different browser is revoked at once. */
  async verify(token, stage, userAgent = '') {
    if (!token) return null;
    const tokenHash = hash(token);
    const session = await this.#store.find(tokenHash);
    if (!session || session.stage !== stage) return null;
    const now = this.#now();
    const expired = now >= session.expiresAt || now - session.lastSeen >= LIMITS[stage].idle;
    if (expired || session.agentHash !== hash(userAgent)) {
      await this.#store.remove(tokenHash);
      return null;
    }
    await this.#store.touch(tokenHash, now);
    return { userId: session.userId };
  }

  /** Second factor passed: the old token dies and a new one is issued (stops session fixation). */
  async upgrade(token, userAgent = '') {
    const session = await this.verify(token, 'pending_2fa', userAgent);
    if (!session) return null;
    await this.revoke(token);
    return this.create(session.userId, 'full', userAgent);
  }

  revoke(token) { return this.#store.remove(hash(token)); }

  /** Use after a password change, a role change or "log out everywhere". */
  revokeAll(userId) { return this.#store.removeForUser(String(userId)); }
}

module.exports = { SessionManager };
