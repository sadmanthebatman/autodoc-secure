import { route } from '@/lib/auth';
import { invalid, notFound } from '@/lib/errors';
import { security } from '@/lib/security/server';
import { oneOf, text } from '@/lib/validate';
import { UserModel, publicUser } from '@/models/user.model';

export const dynamic = 'force-dynamic';

export const POST = route(['admin'], async ({ user, body }) => {
  const id = text(body.userId, 'User');
  if (id === user.id) throw invalid('You cannot change your own account status');
  const status = oneOf(body.status, ['active', 'suspended'] as const, 'Status');
  const reason = text(body.reason, 'Reason', { max: 500, optional: status === 'active' });
  const updated = await UserModel.setAccount(id, { status }, reason);
  if (!updated) throw notFound('User');
  if (status === 'suspended') await (await security()).sessions.revokeAll(id);
  return publicUser(updated);
});
