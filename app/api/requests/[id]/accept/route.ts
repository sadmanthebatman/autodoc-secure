import { requestFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { HttpError, notFound } from '@/lib/errors';
import { BookingModel } from '@/models/booking.model';
import { RequestModel } from '@/models/request.model';

export const dynamic = 'force-dynamic';

export const POST = route(['customer'], async ({ user, params, body }) => {
  const request = await requestFor(user, params.id);
  const quote = request.quotes.find((q) => q.id === body.quoteId);
  if (!quote) throw notFound('Quote');
  // The database allows one booking per request, so two clicks at once cannot book twice.
  const booking = await BookingModel.create({
    requestId: request.id, vehicleId: request.vehicleId, vehicleName: request.vehicleName,
    customerId: user.id, customerName: user.name, customerPhone: user.phone,
    garageId: quote.garageId, garageName: quote.garageName, serviceTitle: request.title, serviceType: request.category,
    serviceDescription: request.description, price: quote.price, warrantyDays: quote.warrantyDays, status: 'pending',
  });
  if (!booking) throw new HttpError(409, 'This repair request is already booked');
  await RequestModel.update(request.id, { status: 'booked', acceptedQuoteId: quote.id });
  return booking;
});
