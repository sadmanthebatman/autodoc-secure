import { route } from '@/lib/auth';
import { bookingsFor, changeBooking } from '@/lib/bookings';
import { text } from '@/lib/validate';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', ({ user }) => bookingsFor(user));
export const PUT = route('signed-in', ({ user, body }) => changeBooking(user, text(body.id, 'Booking'), body));
