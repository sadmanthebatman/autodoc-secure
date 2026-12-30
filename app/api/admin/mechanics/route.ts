import { route } from '@/lib/auth';
import { notFound } from '@/lib/errors';
import { text } from '@/lib/validate';
import { GarageModel } from '@/models/garage.model';
import { MechanicModel } from '@/models/mechanic.model';
import { UserModel } from '@/models/user.model';

export const dynamic = 'force-dynamic';

export const GET = route(['admin'], () => MechanicModel.findAll());

export const POST = route(['admin'], async ({ body }) => {
  const userId = text(body.mechanicUserId, 'Mechanic');
  const garageId = text(body.garageId, 'Garage');
  if ((await UserModel.findById(userId))?.role !== 'mechanic') throw notFound('Mechanic');
  if (!(await GarageModel.findById(garageId))) throw notFound('Garage');
  return MechanicModel.assignByAdmin(userId, garageId);
});
