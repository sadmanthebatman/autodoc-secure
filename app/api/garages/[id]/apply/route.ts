import { route } from '@/lib/auth';
import { applyToGarage } from '@/lib/mechanics';

export const dynamic = 'force-dynamic';

export const POST = route(['mechanic'], ({ user, params, body }) => applyToGarage(user, params.id, body));
