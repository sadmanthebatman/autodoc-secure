import { myGarage } from '@/lib/access';
import { route } from '@/lib/auth';
import { MechanicModel } from '@/models/mechanic.model';

export const dynamic = 'force-dynamic';

export const PATCH = route(['garage'], async ({ user, params }) => MechanicModel.decide(params.id, await myGarage(user), false));
