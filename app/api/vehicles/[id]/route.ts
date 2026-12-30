import { vehicleFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { readVehicle } from '@/lib/vehicles';
import { VehicleModel } from '@/models/vehicle.model';

export const dynamic = 'force-dynamic';

export const GET = route(['customer', 'admin'], ({ user, params }) => vehicleFor(user, params.id));

export const PUT = route(['customer'], async ({ user, params, body }) => {
  const vehicle = await vehicleFor(user, params.id);
  return VehicleModel.update(vehicle.id, await readVehicle(vehicle.id, body));
});
