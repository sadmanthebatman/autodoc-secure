import { bookingFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { insert } from '@/lib/db/sealed';
import { HttpError } from '@/lib/errors';
import { number, text } from '@/lib/validate';
import { GarageModel, toReview } from '@/models/garage.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', ({ req }) => GarageModel.reviewStats(text(req.nextUrl.searchParams.get('garageId'), 'Garage')));

export const POST = route(['customer'], async ({ user, body }) => {
  const booking = await bookingFor(user, text(body.bookingId, 'Booking'));
  if (booking.status !== 'completed') throw new HttpError(409, 'You can review a repair once it is completed');
  const review = await insert('reviews', { booking_id: booking.id, garage_id: booking.garageId }, {
    garageName: booking.garageName, customerName: user.name,
    garageRating: number(body.garageRating, 'Garage rating', { min: 1, max: 5 }),
    mechanicRating: body.mechanicRating ? number(body.mechanicRating, 'Mechanic rating', { min: 1, max: 5 }) : undefined,
    comment: text(body.comment, 'Comment', { max: 2000, optional: true }),
  });
  if (!review) throw new HttpError(409, 'You already reviewed this repair');
  return toReview(review);
});
