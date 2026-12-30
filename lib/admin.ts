import 'server-only';
import { sql } from './db';
import { hashPassword } from './security';
import { security } from './security/server';
import { UserModel } from '@/models/user.model';

let checked = false;

/** Creates the first administrator from ADMIN_EMAIL and ADMIN_PASSWORD. Does nothing once an admin exists. */
export async function ensureAdmin() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (checked || !email || !password) return;
  await security();
  const [admin] = await sql`SELECT 1 FROM users WHERE role = 'admin' LIMIT 1`;
  if (!admin) await UserModel.create({ name: 'Administrator', email, role: 'admin', passwordHash: hashPassword(password) });
  checked = true;
}
