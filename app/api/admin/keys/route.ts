import { route } from '@/lib/auth';
import { reencryptSealedTables } from '@/lib/db/sealed';
import { security } from '@/lib/security/server';
import { oneOf } from '@/lib/validate';
import { PhotoModel } from '@/models/photo.model';
import { UserModel } from '@/models/user.model';

export const dynamic = 'force-dynamic';

const overview = async () => {
  const { keys } = await security();
  await keys.reload();
  return { publicKeys: keys.publicKeys(), history: await keys.history() };
};

export const GET = route(['admin'], overview);

/**
 * With a purpose: creates a new key, then moves all stored data to it.
 * Without one: only moves data that still uses a retired key, to finish a rotation that was interrupted.
 */
export const POST = route(['admin'], async ({ body }) => {
  const { keys } = await security();
  if (body.purpose !== undefined) await keys.rotate(oneOf(body.purpose, ['profile', 'content', 'mac'] as const, 'Key'));
  const reencrypted = (await UserModel.reencryptAll()) + (await reencryptSealedTables()) + (await PhotoModel.reencryptAll());
  return { ...(await overview()), reencrypted };
});
