import { bookingFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { changeBooking } from '@/lib/bookings';
import { findOne } from '@/lib/db/sealed';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', async ({ user, params }) => {
  const booking = await bookingFor(user, params.id);
  return { ...booking, hasReview: Boolean(await findOne('reviews', { booking_id: booking.id })) };
});

export const PUT = route('signed-in', ({ user, params, body }) => changeBooking(user, params.id, body));
