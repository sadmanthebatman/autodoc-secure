import { route } from '@/lib/auth';
import { invalid, notFound } from '@/lib/errors';
import { security } from '@/lib/security/server';
import { text } from '@/lib/validate';
import { UserModel } from '@/models/user.model';

export const dynamic = 'force-dynamic';

/** For a user who lost their phone. They set up a new authenticator app at the next sign-in. */
export const POST = route(['admin'], async ({ user, body }) => {
  const id = text(body.userId, 'User');
  if (id === user.id) throw invalid('You cannot reset your own two-step login');
  if (!(await UserModel.setAccount(id, { totp_enabled: false }))) throw notFound('User');
  await (await security()).sessions.revokeAll(id);
});
