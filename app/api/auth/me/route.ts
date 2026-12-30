import { route } from '@/lib/auth';
import { text } from '@/lib/validate';
import { PhotoModel } from '@/models/photo.model';
import { UserModel, publicUser } from '@/models/user.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', async ({ user }) => publicUser(user));

export const PUT = route('signed-in', async ({ user, body }) => {
  const updated = await UserModel.updateProfile(user.id, {
    name: text(body.name, 'Name', { max: 100 }),
    phone: text(body.phone, 'Phone', { max: 30, optional: true }),
    location: text(body.location, 'Location', { optional: true }),
    avatarUrl: await PhotoModel.storeOne(body.avatarUrl, `user:${user.id}`),
  });
  return publicUser(updated!);
});
