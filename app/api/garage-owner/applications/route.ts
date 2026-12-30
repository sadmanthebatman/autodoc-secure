import { myGarage } from '@/lib/access';
import { route } from '@/lib/auth';
import { MechanicModel } from '@/models/mechanic.model';

export const dynamic = 'force-dynamic';

export const GET = route(['garage'], async ({ user }) => MechanicModel.findByGarage((await myGarage(user)).id, 'PENDING'));
