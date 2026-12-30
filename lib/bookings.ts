import 'server-only';
import { bookingFor, myGarage } from './access';
import { HttpError, forbidden } from './errors';
import type { BookingStatus, Role, ServiceBooking } from './types';
import { oneOf, text } from './validate';
import { BookingModel } from '@/models/booking.model';
import { GarageModel } from '@/models/garage.model';
import { InvoiceModel } from '@/models/invoice.model';
import { MechanicModel } from '@/models/mechanic.model';
import { PhotoModel } from '@/models/photo.model';
import type { Account } from '@/models/user.model';

// Which role may move a booking to a status, and from which statuses.
const TRANSITIONS: Record<BookingStatus, { by: Role[]; from: BookingStatus[] }> = {
  pending: { by: [], from: [] },
  accepted: { by: ['garage'], from: ['pending'] },
  in_progress: { by: ['garage', 'mechanic'], from: ['accepted'] },
  customer_approved: { by: ['customer'], from: ['in_progress'] },
  completed: { by: ['garage', 'mechanic'], from: ['customer_approved'] },
  cancelled: { by: ['garage', 'customer'], from: ['pending', 'accepted'] },
};

export function bookingsFor(user: Account): Promise<ServiceBooking[]> {
  if (user.role === 'customer') return BookingModel.find({ customer_id: user.id });
  if (user.role === 'mechanic') return BookingModel.find({ mechanic_id: user.id });
  if (user.role === 'garage') return myGarage(user).then((garage) => BookingModel.find({ garage_id: garage.id }));
  return BookingModel.find();
}

export async function changeBooking(user: Account, id: string, body: Record<string, any>): Promise<ServiceBooking> {
  const booking = await bookingFor(user, id);
  const change: Parameters<typeof BookingModel.update>[1] = {};

  if (body.status !== undefined) change.status = oneOf(body.status, Object.keys(TRANSITIONS) as BookingStatus[], 'Status');

  if (body.mechanicName !== undefined) {
    if (user.role !== 'garage') throw forbidden();
    change.mechanicName = text(body.mechanicName, 'Mechanic', { max: 100 });
    // A name that is not on the garage's staff list is only a label: it gives nobody access to the job.
    const staff = await MechanicModel.findByGarage(booking.garageId, 'ACCEPTED');
    change.mechanicId = staff.find((mechanic) => mechanic.userName === change.mechanicName)?.userId ?? null;
  }

  for (const field of ['beforePhotos', 'afterPhotos'] as const) {
    if (body[field] === undefined) continue;
    if (user.role !== 'garage' && user.role !== 'mechanic') throw forbidden();
    change[field] = await PhotoModel.store(body[field], `booking:${booking.id}`);
  }

  const updated = await BookingModel.update(booking.id, change, (current) => {
    if (!change.status || change.status === current.status) return;
    const { by, from } = TRANSITIONS[change.status];
    if (!by.includes(user.role)) throw forbidden();
    if (change.status === 'completed' && current.status === 'in_progress') {
      throw new HttpError(409, 'The customer must approve the repair before the job can be completed.');
    }
    if (!from.includes(current.status)) throw new HttpError(409, `A booking cannot go from "${current.status}" to "${change.status}"`);
  });
  if (change.status === 'completed' && !(await InvoiceModel.findByBooking(booking.id))) {
    await InvoiceModel.issueDefault(updated!, await GarageModel.findById(booking.garageId));
  }
  return updated!;
}
