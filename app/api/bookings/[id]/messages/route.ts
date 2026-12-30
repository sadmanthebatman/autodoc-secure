import { bookingFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { text } from '@/lib/validate';
import { BookingModel } from '@/models/booking.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', async ({ user, params }) => BookingModel.messages((await bookingFor(user, params.id)).id));

/** The sender is always the signed-in user, never a name sent by the browser. */
export const POST = route('signed-in', async ({ user, params, body }) =>
  BookingModel.addMessage((await bookingFor(user, params.id)).id, user, text(body.text, 'Message', { max: 2000 })));
