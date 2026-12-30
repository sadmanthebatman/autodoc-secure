import { myGarage } from '@/lib/access';
import { route } from '@/lib/auth';
import { invalid } from '@/lib/errors';
import { text } from '@/lib/validate';
import { GarageModel } from '@/models/garage.model';
import { PhotoModel } from '@/models/photo.model';

export const dynamic = 'force-dynamic';

export const GET = route(['garage'], ({ user }) => myGarage(user));

export const POST = route(['garage'], async ({ user, body }) => {
  const garage = await myGarage(user);
  if (!Array.isArray(body.specialties) || body.specialties.length > 20) throw invalid('Choose at most 20 specialties');
  const scope = `garage:${garage.id}`;
  return GarageModel.update(garage.id, {
    name: text(body.name, 'Garage name'),
    address: text(body.address, 'Address', { max: 300 }),
    phone: text(body.phone, 'Phone', { max: 30, optional: true }),
    email: text(body.email, 'Email', { optional: true }),
    specialties: body.specialties.map((item) => text(item, 'Specialty', { max: 60 })),
    imageUrl: await PhotoModel.storeOne(body.imageUrl, scope),
    coverUrl: await PhotoModel.storeOne(body.coverUrl, scope),
  });
});
