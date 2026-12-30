import { route } from '@/lib/auth';
import { finishSecondStep } from '@/lib/two-factor';
import { text } from '@/lib/validate';

export const dynamic = 'force-dynamic';

export const POST = route('public', (context) => finishSecondStep(text(context.body.code, 'Code', { max: 10 }), context));
