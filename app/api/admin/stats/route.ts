import { route } from '@/lib/auth';
import type { AdminStats } from '@/lib/types';
import { find } from '@/lib/db/sealed';
import { BookingModel } from '@/models/booking.model';
import { GarageModel } from '@/models/garage.model';
import { UserModel } from '@/models/user.model';

export const dynamic = 'force-dynamic';

/** Totals per month for the last five months, counted from the real dates. */
function lastMonths() {
  const now = new Date();
  return [4, 3, 2, 1, 0].map((ago) => {
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - ago, 1));
    return { key: date.toISOString().slice(0, 7), month: date.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' }) };
  });
}

export const GET = route(['admin'], async (): Promise<AdminStats> => {
  const [users, bookings, garages, verifications] = await Promise.all([
    UserModel.findAll(), BookingModel.find(), find('garages'), GarageModel.findVerifications(),
  ]);
  const completed = bookings.filter((b) => b.status === 'completed');
  const months = lastMonths();
  const revenueData = months.map(({ key, month }) => ({
    month, revenue: completed.filter((b) => b.createdAt.startsWith(key)).reduce((sum, b) => sum + b.price!, 0),
  }));
  return {
    totalUsers: users.length, totalGarages: garages.length, totalMechanics: users.filter((u) => u.role === 'mechanic').length,
    totalBookings: bookings.length, completedBookings: completed.length,
    activeBookings: bookings.filter((b) => b.status === 'accepted' || b.status === 'in_progress').length,
    pendingVerifications: verifications.length, revenueThisMonth: revenueData[4].revenue, revenueData,
    userGrowth: months.map(({ key, month }) => ({ month, users: users.filter((u) => u.createdAt.slice(0, 7) <= key).length })),
  };
});
