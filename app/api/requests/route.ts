import { myGarage, requestFor, requestsFor, vehicleFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { HttpError, forbidden } from '@/lib/errors';
import { newId } from '@/lib/ids';
import { readRequest } from '@/lib/requests';
import { number, text } from '@/lib/validate';
import { RequestModel } from '@/models/request.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', ({ user }) => requestsFor(user));

/** Customers create repair requests. Garages answer them with a quote. */
export const POST = route(['customer', 'garage'], async ({ user, body }) => {
  if (body.action === 'quote') {
    const garage = await myGarage(user);
    const request = await requestFor(user, text(body.requestId, 'Request'));
    if (request.status !== 'open' && request.status !== 'quoted') throw new HttpError(409, 'This request no longer accepts quotes');
    if (request.quotes.length) throw new HttpError(409, 'You already sent a quote for this request');
    const quote = {
      garageName: garage.name,
      price: number(body.price, 'Price', { min: 1 }),
      eta: text(body.eta, 'Estimated time', { max: 100 }),
      notes: text(body.notes, 'Notes', { max: 1000, optional: true }),
      warrantyDays: number(body.warrantyDays ?? 90, 'Warranty', { max: 3650 }),
    };
    // If the customer booked another garage a moment ago, the request stays booked.
    await RequestModel.update(request.id, { status: 'quoted' }, (status) => {
      if (status === 'booked') throw new HttpError(409, 'This request was just booked with another garage');
    });
    await RequestModel.addQuote(request.id, garage.id, quote);
    return requestFor(user, request.id);
  }

  if (user.role !== 'customer') throw forbidden();
  const vehicle = await vehicleFor(user, text(body.vehicleId, 'Vehicle'));
  const id = newId('req');
  return RequestModel.create(
    { id, ownerId: user.id, vehicleId: vehicle.id, status: 'open' },
    { ...(await readRequest(id, body)), vehicleName: `${vehicle.make} ${vehicle.model} (${vehicle.year})`, ownerName: user.name }
  );
});
