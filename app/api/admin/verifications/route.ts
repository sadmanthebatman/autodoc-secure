import { route } from '@/lib/auth';
import { notFound } from '@/lib/errors';
import { oneOf, text } from '@/lib/validate';
import { GarageModel } from '@/models/garage.model';

export const dynamic = 'force-dynamic';

export const GET = route(['admin'], () => GarageModel.findVerifications());

export const POST = route(['admin'], async ({ body }) => {
  const status = oneOf(body.status, ['approved', 'rejected'] as const, 'Status');
  const reason = text(body.reason, 'Reason', { max: 500, optional: true });
  if (!(await GarageModel.setVerification(text(body.id, 'Verification'), status, reason))) throw notFound('Verification');
});
