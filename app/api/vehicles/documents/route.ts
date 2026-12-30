import { vehicleFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { invalid } from '@/lib/errors';
import { oneOf, text } from '@/lib/validate';
import { VehicleModel } from '@/models/vehicle.model';

export const dynamic = 'force-dynamic';

export const POST = route(['customer'], async ({ user, body }) => {
  const vehicle = await vehicleFor(user, text(body.vehicleId, 'Vehicle'));
  const expiryDate = text(body.expiryDate, 'Expiry date', { max: 10 });
  if (Number.isNaN(Date.parse(expiryDate))) throw invalid('Expiry date is not a valid date');
  return VehicleModel.addDocument(vehicle.id, {
    type: oneOf(body.type, ['insurance', 'registration', 'inspection', 'warranty', 'other'] as const, 'Document type'),
    name: text(body.name, 'Document name'),
    expiryDate,
  });
});
