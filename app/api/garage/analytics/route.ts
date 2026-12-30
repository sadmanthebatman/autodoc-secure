import { myGarage } from '@/lib/access';
import { route } from '@/lib/auth';
import type { GarageAnalytics } from '@/lib/types';
import { BookingModel } from '@/models/booking.model';

export const dynamic = 'force-dynamic';

const LABELS = { pending: 'Pending', accepted: 'Accepted', in_progress: 'In Progress', completed: 'Completed', cancelled: 'Cancelled' };

export const GET = route(['garage'], async ({ user }): Promise<GarageAnalytics> => {
  const garage = await myGarage(user);
  const bookings = await BookingModel.find({ garage_id: garage.id });
  const completed = bookings.filter((b) => b.status === 'completed');
  const year = new Date().getUTCFullYear();
  return {
    monthlyRevenue: Array.from({ length: 12 }, (_, i) => ({
      month: new Date(Date.UTC(year, i, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }),
      revenue: completed.filter((b) => b.createdAt.startsWith(`${year}-${String(i + 1).padStart(2, '0')}`)).reduce((sum, b) => sum + b.price!, 0),
    })),
    bookingsByStatus: Object.entries(LABELS).map(([status, label]) => ({ status: label, count: bookings.filter((b) => b.status === status).length })),
    totalRevenue: completed.reduce((sum, b) => sum + b.price!, 0), totalBookings: bookings.length,
    completedBookings: completed.length, averageRating: garage.rating,
  };
});
