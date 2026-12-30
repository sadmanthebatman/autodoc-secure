'use strict';
// Storage for keys and sessions: in memory (tests, demo) and PostgreSQL (the real app).

class MemoryKeyStore {
  records = [];
  async list() { return this.records.map((r) => ({ ...r })); }
  async insert(record) {
    if (!this.records.some((r) => r.purpose === record.purpose && r.status === 'active')) this.records.push({ ...record });
  }
  async rotate(record) {
    for (const r of this.records) if (r.purpose === record.purpose) r.status = 'retired';
    this.records.push({ ...record });
  }
}

class SqlKeyStore {
  /** @param sql tagged-template query function from lib/db */
  constructor(sql) { this.sql = sql; }

  list() {
    return this.sql`SELECT kid, purpose, algorithm, public_key AS "publicKey",
      wrapped_secret AS "wrappedSecret", record_mac AS "recordMac", status, created_at AS "createdAt"
      FROM crypto_keys ORDER BY created_at`;
  }

  // If two servers start together, the unique index lets only one key in.
  insert(r) {
    return this.sql`INSERT INTO crypto_keys (kid, purpose, algorithm, public_key, wrapped_secret, record_mac, status)
      VALUES (${r.kid}, ${r.purpose}, ${r.algorithm}, ${r.publicKey}, ${r.wrappedSecret}, ${r.recordMac}, 'active')
      ON CONFLICT DO NOTHING`;
  }

  // One statement, so there is never a moment without an active key.
  // Counting the retired rows makes PostgreSQL finish the UPDATE before the INSERT.
  rotate(r) {
    return this.sql`WITH retired AS (
        UPDATE crypto_keys SET status = 'retired', retired_at = now()
        WHERE purpose = ${r.purpose} AND status = 'active' RETURNING kid
      )
      INSERT INTO crypto_keys (kid, purpose, algorithm, public_key, wrapped_secret, record_mac, status)
      SELECT ${r.kid}, ${r.purpose}, ${r.algorithm}, ${r.publicKey}, ${r.wrappedSecret}, ${r.recordMac}, 'active'
      FROM (SELECT count(*) FROM retired) AS done`;
  }
}

class MemorySessionStore {
  sessions = new Map();
  async insert(s) { this.sessions.set(s.tokenHash, { ...s }); }
  async find(tokenHash) { return this.sessions.get(tokenHash); }
  async touch(tokenHash, now) { this.sessions.get(tokenHash).lastSeen = now; }
  async remove(tokenHash) { this.sessions.delete(tokenHash); }
  async removeForUser(userId) {
    for (const [k, s] of this.sessions) if (s.userId === userId) this.sessions.delete(k);
  }
}

class SqlSessionStore {
  constructor(sql) { this.sql = sql; }

  insert(s) {
    return this.sql`INSERT INTO sessions (token_hash, user_id, stage, agent_hash, last_seen, expires_at)
      VALUES (${s.tokenHash}, ${s.userId}, ${s.stage}, ${s.agentHash}, ${s.lastSeen}, ${s.expiresAt})`;
  }

  async find(tokenHash) {
    const [r] = await this.sql`SELECT * FROM sessions WHERE token_hash = ${tokenHash}`;
    return r && {
      tokenHash, userId: r.user_id, stage: r.stage, agentHash: r.agent_hash,
      lastSeen: Number(r.last_seen), expiresAt: Number(r.expires_at),
    };
  }

  touch(tokenHash, now) { return this.sql`UPDATE sessions SET last_seen = ${now} WHERE token_hash = ${tokenHash}`; }
  remove(tokenHash) { return this.sql`DELETE FROM sessions WHERE token_hash = ${tokenHash}`; }
  removeForUser(userId) { return this.sql`DELETE FROM sessions WHERE user_id = ${userId}`; }
  removeExpired(now) { return this.sql`DELETE FROM sessions WHERE expires_at <= ${now}`; }
}

module.exports = { MemoryKeyStore, SqlKeyStore, MemorySessionStore, SqlSessionStore };
