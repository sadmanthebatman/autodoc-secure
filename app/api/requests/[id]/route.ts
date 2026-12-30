import { requestFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { HttpError } from '@/lib/errors';
import { readRequest } from '@/lib/requests';
import { RequestModel } from '@/models/request.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', ({ user, params }) => requestFor(user, params.id));

export const PUT = route(['customer'], async ({ user, params, body }) => {
  const request = await requestFor(user, params.id);
  return RequestModel.update(request.id, await readRequest(request.id, body), (status) => {
    if (status !== 'open' && status !== 'quoted') throw new HttpError(409, 'A booked request can no longer be edited');
  });
});
