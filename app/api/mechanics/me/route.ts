import { route } from '@/lib/auth';
import { invalid } from '@/lib/errors';
import { applyToGarage, storeCredential } from '@/lib/mechanics';
import { oneOf, text } from '@/lib/validate';
import { MechanicModel } from '@/models/mechanic.model';

export const dynamic = 'force-dynamic';

export const GET = route(['mechanic'], ({ user }) => MechanicModel.findByUserId(user.id));

export const POST = route(['mechanic'], async ({ user, body }) => {
  const action = oneOf(body.action, ['upload_credential', 'apply_garage'] as const, 'Action');
  if (action === 'apply_garage') return applyToGarage(user, text(body.garageId, 'Garage'), body);
  const credential = await storeCredential(user, body.credentialUrl);
  if (!credential) throw invalid('Please choose a certificate photo');
  return MechanicModel.saveCredential(user.id, credential);
});
