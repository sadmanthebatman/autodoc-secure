import { route } from '@/lib/auth';
import { security } from '@/lib/security/server';

export const dynamic = 'force-dynamic';

export const POST = route('public', async ({ sessionToken, setSession }) => {
  if (sessionToken) await (await security()).sessions.revoke(sessionToken);
  setSession(null);
});
