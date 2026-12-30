import 'server-only';
import { query, sql } from '@/lib/db';
import { invalid, notFound } from '@/lib/errors';
import { newId } from '@/lib/ids';
import { security } from '@/lib/security/server';
import { isWebLink } from '@/lib/validate';

// Photos are encrypted with RSA like every other post, block by block. That is slow for large
// files, so the browser shrinks photos first and anything bigger than this is refused.
const MAX_BYTES = 45_000;
const MAX_PHOTOS = 6;

const context = (p: { id: string; scope: string; mime: string }) => JSON.stringify(['photos', p.id, p.scope, p.mime]);

async function save(dataUrl: string, scope: string): Promise<string> {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/.exec(dataUrl);
  if (!match) throw invalid('Photos must be JPEG, PNG or WebP images');
  const bytes = Buffer.from(match[2], 'base64');
  if (bytes.length > MAX_BYTES) throw invalid(`Each photo must be under ${MAX_BYTES / 1000} KB`);
  const photo = { id: newId('photo'), scope, mime: match[1] };
  const { cipher } = await security();
  await sql`INSERT INTO photos (id, scope, mime, sealed)
    VALUES (${photo.id}, ${scope}, ${photo.mime}, ${cipher.encrypt('content', bytes, context(photo))})`;
  return `photo:${photo.id}`;
}

export const PhotoModel = {
  /**
   * Turns photos sent by the browser into references that can be stored in a record.
   * `scope` says who may see them, e.g. "booking:book-1f2e"; see lib/access.ts.
   */
  async store(values: unknown, scope: string): Promise<string[]> {
    const photos = Array.isArray(values) ? values.filter(Boolean) : [];
    if (photos.length > MAX_PHOTOS) throw invalid(`At most ${MAX_PHOTOS} photos are allowed`);
    const references: string[] = [];
    for (const photo of photos) {
      const id = /^\/api\/photos\/(photo-[0-9a-f]+)(\?|$)/.exec(String(photo))?.[1];
      if (id) {
        // A photo that is already stored may only be used again in the same place.
        const [known] = await sql`SELECT 1 FROM photos WHERE id = ${id} AND scope = ${scope}`;
        if (!known) throw invalid('Unknown photo');
        references.push(`photo:${id}`);
      } else {
        references.push(isWebLink(photo) ? photo : await save(String(photo), scope));
      }
    }
    return references;
  },

  async storeOne(value: unknown, scope: string): Promise<string | undefined> {
    return (await this.store(value ? [value] : [], scope))[0];
  },

  async scopeOf(id: string): Promise<string> {
    await security();
    const [photo] = await sql`SELECT scope FROM photos WHERE id = ${id}`;
    if (!photo) throw notFound('Photo');
    return photo.scope;
  },

  async read(id: string): Promise<{ mime: string; bytes: Buffer }> {
    const { cipher } = await security();
    const [photo] = await sql`SELECT * FROM photos WHERE id = ${id}`;
    if (!photo) throw notFound('Photo');
    return { mime: photo.mime, bytes: await cipher.decryptBytes('content', photo.sealed, context(photo as any)) };
  },

  async reencryptAll() {
    const { cipher } = await security();
    let changed = 0;
    for (const { id } of await sql`SELECT id FROM photos`) {
      const [photo] = await sql`SELECT * FROM photos WHERE id = ${id}`;
      const fresh = photo && (await cipher.refresh('content', photo.sealed, context(photo as any)));
      if (!fresh) continue;
      await query('UPDATE photos SET sealed = $3 WHERE id = $1 AND sealed = $2', [id, photo.sealed, fresh]);
      changed++;
    }
    return changed;
  },
};
