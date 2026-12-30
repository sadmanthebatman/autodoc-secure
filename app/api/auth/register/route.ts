import { route } from '@/lib/auth';
import { HttpError, invalid } from '@/lib/errors';
import { hashPassword } from '@/lib/security';
import { beginSecondStep } from '@/lib/two-factor';
import { oneOf, text } from '@/lib/validate';
import { GarageModel } from '@/models/garage.model';
import { UserModel } from '@/models/user.model';

export const dynamic = 'force-dynamic';

export const POST = route('public', async (context) => {
  const { body } = context;
  const name = text(body.name, 'Name', { max: 100 });
  const email = text(body.email, 'Email', { max: 200 });
  const phone = text(body.phone, 'Phone', { max: 30, optional: true });
  // Administrators cannot register here; see ADMIN_EMAIL in .env.example.
  const role = oneOf(body.role, ['customer', 'garage', 'mechanic'] as const, 'Account type');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw invalid('Enter a valid email address');
  const password = typeof body.password === 'string' ? body.password : '';
  if (password.length < 8 || password.length > 200) throw invalid('The password must have at least 8 characters');

  const user = await UserModel.create({ name, email, phone, role, passwordHash: hashPassword(password) });
  if (!user) throw new HttpError(409, 'An account with this email already exists. Please sign in instead.');
  if (role === 'garage') await GarageModel.forOwner(user);
  return beginSecondStep(user, context);
});
