import { route } from '@/lib/auth';
import { countSampleUsers, loadSampleData, removeSampleData } from '@/lib/sample-data';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // every sample password is hashed separately, about a second each

export const GET = route(['admin'], async () => ({ users: await countSampleUsers() }));
export const POST = route(['admin'], () => loadSampleData());
export const DELETE = route(['admin'], () => removeSampleData());
