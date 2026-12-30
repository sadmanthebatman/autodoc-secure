import 'server-only';
import { neon } from '@neondatabase/serverless';
import { Pool } from 'pg';
import { SCHEMA } from './schema';

type Row = Record<string, any>;
interface Driver {
  tag: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>;
  query: (text: string, values?: unknown[]) => Promise<Row[]>;
}

/** Problems with the server's setup. Their message is safe to show, because it never contains a secret. */
export class ConfigError extends Error {
  name = 'ConfigError';
}

function connect(): Driver {
  const url = process.env.DATABASE_URL;
  if (!url) throw new ConfigError('DATABASE_URL is not set. Copy .env.example to .env and fill it in.');

  if (new URL(url).hostname.endsWith('.neon.tech')) {
    // no-store: Next.js must never answer a database query from its cache.
    const db = neon(url, { fetchOptions: { cache: 'no-store' } });
    return {
      tag: (strings, ...values) => db(strings, ...values) as Promise<Row[]>,
      query: (text, values = []) => db.query(text, values) as Promise<Row[]>,
    };
  }

  const pool = new Pool({ connectionString: url });
  const query: Driver['query'] = async (text, values = []) => (await pool.query(text, values as any[])).rows;
  return {
    tag: (strings, ...values) => query(strings.reduce((text, part, i) => `${text}$${i}${part}`), values),
    query,
  };
}

// Kept on globalThis so that development reloads reuse one connection pool.
const shared = globalThis as unknown as { autodocDb?: Driver; autodocSchema?: Promise<void> };
const driver = () => (shared.autodocDb ??= connect());

/** sql`SELECT ... WHERE id = ${id}`: values are always sent separately from the query text. */
export const sql: Driver['tag'] = async (strings, ...values) => driver().tag(strings, ...values);
export const query: Driver['query'] = async (text, values) => driver().query(text, values);

async function createSchema() {
  const [found] = await sql`SELECT to_regclass('login_attempts') IS NOT NULL AS ready,
    to_regclass('users') IS NOT NULL AS has_users`;
  if (found.ready) return;
  if (found.has_users) {
    const [column] = await sql`SELECT 1 FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'email_index' AND table_schema = current_schema()`;
    if (!column) {
      throw new ConfigError('This database holds the old, unencrypted AutoDoc tables. Point DATABASE_URL at a new, empty database.');
    }
  }
  for (const statement of SCHEMA) await query(statement);
}

/** Creates the tables on first use. A failed attempt is retried on the next request. */
export function initDatabase(): Promise<void> {
  shared.autodocSchema ??= createSchema().catch((error) => {
    shared.autodocSchema = undefined;
    throw error;
  });
  return shared.autodocSchema;
}
