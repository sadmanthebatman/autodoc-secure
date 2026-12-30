import { route } from '@/lib/auth';
import { ensureAdmin } from '@/lib/admin';
import { beginSecondStep, checkPassword } from '@/lib/two-factor';
import { text } from '@/lib/validate';

export const dynamic = 'force-dynamic';

export const POST = route('public', async (context) => {
  await ensureAdmin();
  const email = text(context.body.email, 'Email');
  const password = typeof context.body.password === 'string' ? context.body.password.slice(0, 200) : '';
  return beginSecondStep(await checkPassword(email, password), context);
});
