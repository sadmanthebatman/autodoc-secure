import { route } from '@/lib/auth';
import { UserModel, publicUser } from '@/models/user.model';

export const dynamic = 'force-dynamic';

export const GET = route(['admin'], async () => (await UserModel.findAll()).map(publicUser));
