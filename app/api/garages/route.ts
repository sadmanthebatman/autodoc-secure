import { route } from '@/lib/auth';
import { GarageModel } from '@/models/garage.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', () => GarageModel.findAll());
