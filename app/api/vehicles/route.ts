import { vehicleFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { newId } from '@/lib/ids';
import { readVehicle } from '@/lib/vehicles';
import { text } from '@/lib/validate';
import { VehicleModel } from '@/models/vehicle.model';

export const dynamic = 'force-dynamic';

export const GET = route(['customer'], ({ user }) => VehicleModel.find({ owner_id: user.id }));

export const POST = route(['customer'], async ({ user, body }) => {
  const id = newId('veh');
  return VehicleModel.create(id, user.id, await readVehicle(id, body));
});

export const DELETE = route(['customer'], async ({ user, req }) => {
  const vehicle = await vehicleFor(user, text(req.nextUrl.searchParams.get('id'), 'Vehicle'));
  await VehicleModel.delete(vehicle.id);
});
