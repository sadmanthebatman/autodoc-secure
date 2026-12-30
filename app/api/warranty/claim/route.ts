import { bookingFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { HttpError } from '@/lib/errors';
import { newId } from '@/lib/ids';
import { text } from '@/lib/validate';
import { BookingModel } from '@/models/booking.model';
import { InvoiceModel } from '@/models/invoice.model';
import { RequestModel } from '@/models/request.model';

export const dynamic = 'force-dynamic';

/** Creates a free repair job at the garage that did the original work. */
export const POST = route(['customer'], async ({ user, body }) => {
  const original = await bookingFor(user, text(body.bookingId, 'Booking'));
  const invoice = await InvoiceModel.findByBooking(original.id);
  if (original.status !== 'completed' || !invoice) throw new HttpError(409, 'Only completed repairs have a warranty');
  if (new Date(invoice.warrantyExpiresAt!) < new Date()) throw new HttpError(409, 'The warranty for this repair has expired');

  const description = text(body.description, 'Description', { max: 3000 });
  const title = `[WARRANTY CLAIM] ${original.vehicleName}`;
  const request = await RequestModel.create(
    { id: newId('req'), ownerId: user.id, vehicleId: original.vehicleId, status: 'booked' },
    { title, description, category: 'Warranty Claim', location: user.location || 'Not given', urgency: 'high', photos: [],
      vehicleName: original.vehicleName!, ownerName: user.name }
  );
  const booking = await BookingModel.create({
    requestId: request.id, vehicleId: original.vehicleId, vehicleName: original.vehicleName!, customerId: user.id,
    customerName: user.name, customerPhone: user.phone, garageId: original.garageId, garageName: original.garageName!,
    serviceTitle: title, serviceType: 'Warranty Repair', serviceDescription: `${description} (original booking: ${original.id})`,
    price: 0, warrantyDays: 0, status: 'accepted',
  });
  return { booking, request };
});
