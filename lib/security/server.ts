import 'server-only';
import { ConfigError, initDatabase, sql } from '@/lib/db';
import { FieldCipher, KeyManager, SessionManager, SqlKeyStore, SqlSessionStore } from './index';

async function start() {
  if (!process.env.MASTER_KEY) throw new ConfigError('MASTER_KEY is not set. Create one with: npm run master-key');
  await initDatabase();
  const keys = await new KeyManager({ store: new SqlKeyStore(sql), masterKey: process.env.MASTER_KEY }).init();
  return { keys, cipher: new FieldCipher(keys), sessions: new SessionManager({ store: new SqlSessionStore(sql) }) };
}

const shared = globalThis as unknown as { autodocSecurity?: ReturnType<typeof start> };

/** The key manager, cipher and session manager, started once per server. */
export function security() {
  shared.autodocSecurity ??= start().catch((error) => {
    shared.autodocSecurity = undefined;
    throw error;
  });
  return shared.autodocSecurity;
}
