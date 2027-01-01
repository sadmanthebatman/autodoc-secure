import 'server-only';
import { query, sql } from '@/lib/db';
import { newId } from '@/lib/ids';
import { security } from '@/lib/security/server';
import type { Role, User } from '@/lib/types';

export interface Account extends User {
  passwordHash: string;
  totpEnabled: boolean;
  totpLastStep: number;
}

const ENCRYPTED = ['name', 'email', 'phone', 'location', 'avatar_url', 'suspension_reason', 'totp_secret'] as const;
type EncryptedField = (typeof ENCRYPTED)[number];
const context = (field: EncryptedField, id: string) => `users.${field}:${id}`;

/** The columns that decide who may do what. They are signed, so editing them in the database is detected. */
const accountText = (r: Record<string, any>) =>
  JSON.stringify([r.id, r.email_index, r.role, r.status, r.password_hash, r.totp_enabled]);

async function encryptField(field: EncryptedField, id: string, value?: string | null) {
  return value ? (await security()).cipher.encrypt('profile', value, context(field, id)) : null;
}

async function decryptField(field: EncryptedField, row: Record<string, any>): Promise<string | undefined> {
  return row[field] ? (await security()).cipher.decrypt('profile', row[field], context(field, row.id)) : undefined;
}

async function open(row: Record<string, any> | undefined): Promise<Account | null> {
  if (!row) return null;
  await (await security()).cipher.verify(accountText(row), row.account_mac);
  const avatar = await decryptField('avatar_url', row);
  return {
    id: row.id,
    name: (await decryptField('name', row))!,
    email: (await decryptField('email', row))!,
    phone: await decryptField('phone', row),
    location: await decryptField('location', row),
    avatar,
    avatarUrl: avatar,
    suspensionReason: await decryptField('suspension_reason', row),
    role: row.role as Role,
    status: row.status,
    createdAt: new Date(row.created_at).toISOString().split('T')[0],
    passwordHash: row.password_hash,
    totpEnabled: row.totp_enabled,
    totpLastStep: Number(row.totp_last_step),
  };
}

/** Removes everything that must never leave the server. */
export function publicUser({ passwordHash, totpEnabled, totpLastStep, ...user }: Account): User {
  return user;
}

export const UserModel = {
  async findById(id: string) {
    await security();
    const [row] = await sql`SELECT * FROM users WHERE id = ${id}`;
    return open(row);
  },

  /** Emails are encrypted, so the search uses their keyed fingerprint. */
  async findByEmail(email: string) {
    const { cipher } = await security();
    const [row] = await sql`SELECT * FROM users WHERE email_index = ${cipher.emailIndex(email)}`;
    return open(row);
  },

  async findAll(): Promise<Account[]> {
    await security();
    const rows = await sql`SELECT * FROM users ORDER BY created_at DESC`;
    return Promise.all(rows.map(async (row) => (await open(row))!));
  },

  /** Returns null when the email is already registered. */
  async create(
    data: { name: string; email: string; phone?: string; passwordHash: string; role: Role },
    id = newId('user'),
    createdAt?: Date
  ) {
    const { cipher } = await security();
    const row = {
      id, email_index: cipher.emailIndex(data.email), role: data.role, status: 'active',
      password_hash: data.passwordHash, totp_enabled: false,
    };
    const [created] = await sql`
      INSERT INTO users (id, email_index, name, email, phone, password_hash, role, status, account_mac, created_at)
      VALUES (${id}, ${row.email_index}, ${await encryptField('name', id, data.name)}, ${await encryptField('email', id, data.email)},
        ${await encryptField('phone', id, data.phone)}, ${row.password_hash}, ${row.role}, ${row.status}, ${cipher.sign(accountText(row))},
        COALESCE(${createdAt?.toISOString() ?? null}::timestamptz, now()))
      ON CONFLICT (email_index) DO NOTHING RETURNING *`;
    return open(created);
  },

  async updateProfile(id: string, data: { name: string; phone?: string; location?: string; avatarUrl?: string }) {
    const [row] = await sql`
      UPDATE users SET name = ${await encryptField('name', id, data.name)}, phone = ${await encryptField('phone', id, data.phone)},
        location = ${await encryptField('location', id, data.location)}, avatar_url = ${await encryptField('avatar_url', id, data.avatarUrl)}
      WHERE id = ${id} RETURNING *`;
    return open(row);
  },

  /** Changes a signed column. The old signature must still match, so a tampered row is never re-signed. */
  async setAccount(id: string, change: { status?: 'active' | 'suspended'; totp_enabled?: boolean }, reason?: string) {
    const { cipher } = await security();
    const [row] = await sql`SELECT * FROM users WHERE id = ${id}`;
    if (!(await open(row))) return null;
    const next = { ...row, ...change };
    const [updated] = await sql`
      UPDATE users SET status = ${next.status}, totp_enabled = ${next.totp_enabled}, account_mac = ${cipher.sign(accountText(next))},
        suspension_reason = ${next.status === 'suspended' ? (reason ? await encryptField('suspension_reason', id, reason) : row.suspension_reason) : null}
      WHERE id = ${id} AND account_mac = ${row.account_mac} RETURNING *`;
    return open(updated);
  },

  /** The time is stored with the secret, so that an unfinished setup can be continued for a short while. */
  async setTotpSecret(id: string, secret: string) {
    const value = await encryptField('totp_secret', id, `${secret}:${Date.now()}`);
    await sql`UPDATE users SET totp_secret = ${value} WHERE id = ${id} AND totp_enabled = false`;
  },

  async totpSecret(id: string) {
    const [row] = await sql`SELECT id, totp_secret FROM users WHERE id = ${id}`;
    const [secret, createdAt] = ((row && (await decryptField('totp_secret', row))) ?? '').split(':');
    return { secret, createdAt: Number(createdAt ?? 0) };
  },

  /** Marks a one-time code as used. Returns false if it was used already, even by a request at the same moment. */
  async useTotpStep(id: string, step: number) {
    const rows = await sql`UPDATE users SET totp_last_step = ${step} WHERE id = ${id} AND totp_last_step < ${step} RETURNING id`;
    return rows.length === 1;
  },

  /** After a key rotation: moves every user's fields and signature to the newest keys. */
  async reencryptAll() {
    const { keys, cipher } = await security();
    let changed = 0;
    for (const row of await sql`SELECT * FROM users`) {
      await cipher.verify(accountText(row), row.account_mac);
      for (const field of ENCRYPTED) {
        const fresh = row[field] && (await cipher.refresh('profile', row[field], context(field, row.id)));
        if (!fresh) continue;
        await query(`UPDATE users SET ${field} = $3 WHERE id = $1 AND ${field} = $2`, [row.id, row[field], fresh]);
        changed++;
      }
      if (!row.account_mac.startsWith(`${keys.active('mac').kid}.`)) {
        await sql`UPDATE users SET account_mac = ${cipher.sign(accountText(row))} WHERE id = ${row.id} AND account_mac = ${row.account_mac}`;
      }
    }
    return changed;
  },
};
