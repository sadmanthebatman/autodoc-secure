import 'server-only';
import { query } from '.';
import { security } from '@/lib/security/server';
import { newId } from '@/lib/ids';

// For each table: which key encrypts it, and which columns stay readable.
// The readable columns are covered by the HMAC too, so nobody can change a record's
// owner or status directly in the database without being noticed.
const TABLES = {
  garages: { purpose: 'profile', prefix: 'gar', columns: ['owner_id'] },
  mechanics: { purpose: 'profile', prefix: 'mech', columns: ['user_id', 'garage_id', 'application_status'] },
  verifications: { purpose: 'profile', prefix: 'ver', columns: ['status'] },
  vehicles: { purpose: 'content', prefix: 'veh', columns: ['owner_id'] },
  vehicle_documents: { purpose: 'content', prefix: 'doc', columns: ['vehicle_id'] },
  service_requests: { purpose: 'content', prefix: 'req', columns: ['owner_id', 'vehicle_id', 'status', 'accepted_quote_id'] },
  quotes: { purpose: 'content', prefix: 'quote', columns: ['request_id', 'garage_id'] },
  service_bookings: { purpose: 'content', prefix: 'book', columns: ['request_id', 'vehicle_id', 'customer_id', 'garage_id', 'mechanic_id', 'status'] },
  booking_messages: { purpose: 'content', prefix: 'msg', columns: ['booking_id', 'sender_id'] },
  invoices: { purpose: 'content', prefix: 'inv', columns: ['booking_id'] },
  reviews: { purpose: 'content', prefix: 'rev', columns: ['booking_id', 'garage_id'] },
} as const;

export type SealedTable = keyof typeof TABLES;
type Values = Record<string, any>;
export interface SealedRecord {
  id: string;
  createdAt: string;
  /** Readable columns, under their database names. */
  row: Values;
  /** Decrypted content. */
  data: Values;
}

const context = (table: SealedTable, id: string, row: Values) =>
  JSON.stringify([table, id, ...TABLES[table].columns.map((column) => row[column] ?? null)]);

async function open(table: SealedTable, stored: Values): Promise<SealedRecord> {
  const { cipher } = await security();
  const text = await cipher.decrypt(TABLES[table].purpose, stored.sealed, context(table, stored.id, stored));
  return { id: stored.id, createdAt: new Date(stored.created_at).toISOString(), row: stored, data: JSON.parse(text) };
}

/** Table and column names come only from the list above; values are always sent as parameters. */
function columnsOf(table: SealedTable, values: Values): string[] {
  const allowed: readonly string[] = ['id', ...TABLES[table].columns];
  const names = Object.keys(values);
  for (const name of names) if (!allowed.includes(name)) throw new Error(`Unknown column ${table}.${name}`);
  return names;
}

export async function find(table: SealedTable, where: Values = {}): Promise<SealedRecord[]> {
  await security();
  const names = columnsOf(table, where);
  const conditions = names.map((name, i) => (Array.isArray(where[name]) ? `${name} = ANY($${i + 1})` : `${name} = $${i + 1}`));
  const rows = await query(
    `SELECT * FROM ${table} ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''} ORDER BY created_at DESC, id`,
    names.map((name) => where[name])
  );
  return Promise.all(rows.map((row) => open(table, row)));
}

export async function findOne(table: SealedTable, where: Values): Promise<SealedRecord | null> {
  return (await find(table, where))[0] ?? null;
}

/** Returns null when a UNIQUE column already holds the value. */
export async function insert(
  table: SealedTable, row: Values, data: Values, id = newId(TABLES[table].prefix), createdAt?: Date
): Promise<SealedRecord | null> {
  const { cipher } = await security();
  const names = columnsOf(table, row);
  const sealed = cipher.encrypt(TABLES[table].purpose, JSON.stringify(data), context(table, id, row));
  const [stored] = await query(
    `INSERT INTO ${table} (id, sealed, created_at${names.map((name) => `, ${name}`).join('')})
     VALUES ($1, $2, COALESCE($3::timestamptz, now())${names.map((_, i) => `, $${i + 4}`).join('')}) ON CONFLICT DO NOTHING RETURNING *`,
    [id, sealed, createdAt?.toISOString() ?? null, ...names.map((name) => row[name])]
  );
  return stored ? open(table, stored) : null;
}

/**
 * Reads a record, applies `change` and stores it encrypted again. If somebody else saved
 * in between, it starts over with the new version, so no update is lost.
 */
export async function update(
  table: SealedTable,
  id: string,
  change: (current: SealedRecord) => { row?: Values; data?: Values }
): Promise<SealedRecord | null> {
  const { cipher } = await security();
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await findOne(table, { id });
    if (!current) return null;
    const { row = {}, data = {} } = change(current);
    const names = columnsOf(table, row);
    const sealed = cipher.encrypt(
      TABLES[table].purpose,
      JSON.stringify({ ...current.data, ...data }),
      context(table, id, { ...current.row, ...row })
    );
    const [stored] = await query(
      `UPDATE ${table} SET sealed = $3${names.map((name, i) => `, ${name} = $${i + 4}`).join('')}
       WHERE id = $1 AND sealed = $2 RETURNING *`,
      [id, current.row.sealed, sealed, ...names.map((name) => row[name])]
    );
    if (stored) return open(table, stored);
  }
  throw new Error(`Could not update ${table}: too many changes at the same time`);
}

export async function remove(table: SealedTable, where: Values): Promise<void> {
  const names = columnsOf(table, where);
  if (!names.length) throw new Error('remove() needs a condition');
  await query(`DELETE FROM ${table} WHERE ${names.map((name, i) => `${name} = $${i + 1}`).join(' AND ')}`, names.map((name) => where[name]));
}

/** After a key rotation: moves every record to the newest keys. */
export async function reencryptSealedTables(): Promise<number> {
  const { cipher } = await security();
  let changed = 0;
  for (const table of Object.keys(TABLES) as SealedTable[]) {
    for (const stored of await query(`SELECT * FROM ${table}`)) {
      const sealed = await cipher.refresh(TABLES[table].purpose, stored.sealed, context(table, stored.id, stored));
      if (!sealed) continue;
      await query(`UPDATE ${table} SET sealed = $3 WHERE id = $1 AND sealed = $2`, [stored.id, stored.sealed, sealed]);
      changed++;
    }
  }
  return changed;
}
