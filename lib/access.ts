import 'server-only';
import { findOne } from './db/sealed';
import { forbidden, notFound } from './errors';
import type { Garage, ServiceBooking, ServiceRequest, Vehicle } from './types';
import { BookingModel } from '@/models/booking.model';
import { GarageModel } from '@/models/garage.model';
import { RequestModel } from '@/models/request.model';
import { VehicleModel } from '@/models/vehicle.model';
import type { Account } from '@/models/user.model';

// Role checks happen in route(). These functions check ownership: which records a user may touch.
// Records that belong to somebody else are reported as "not found", so ids reveal nothing.

export const myGarage = (user: Account): Promise<Garage> => {
  if (user.role !== 'garage') throw forbidden();
  return GarageModel.forOwner(user);
};

export async function bookingFor(user: Account, id: string): Promise<ServiceBooking> {
  const booking = await BookingModel.findById(id);
  const allowed = booking && (
    user.role === 'admin'
    || (user.role === 'customer' && booking.customerId === user.id)
    || (user.role === 'mechanic' && booking.mechanicId === user.id)
    || (user.role === 'garage' && booking.garageId === (await myGarage(user)).id)
  );
  if (!allowed) throw notFound('Booking');
  return booking;
}

/** What this user may see of a request, or null. Garages see only their own quotes, not their competitors'. */
export function visibleRequest(user: Account, garage: Garage | null, request: ServiceRequest): ServiceRequest | null {
  if (user.role === 'admin' || request.ownerId === user.id) return request;
  const quotes = garage ? request.quotes.filter((quote) => quote.garageId === garage.id) : [];
  const open = request.status === 'open' || request.status === 'quoted';
  if (user.role === 'customer' || !(open || quotes.length)) return null;
  return { ...request, quotes };
}

export async function requestsFor(user: Account): Promise<ServiceRequest[]> {
  if (user.role === 'customer') return RequestModel.find({ owner_id: user.id });
  const garage = user.role === 'garage' ? await myGarage(user) : null;
  return (await RequestModel.find()).map((request) => visibleRequest(user, garage, request)).filter((request): request is ServiceRequest => !!request);
}

export async function requestFor(user: Account, id: string): Promise<ServiceRequest> {
  const request = await RequestModel.findById(id);
  const garage = user.role === 'garage' ? await myGarage(user) : null;
  const visible = request && visibleRequest(user, garage, request);
  if (!visible) throw notFound('Repair request');
  return visible;
}

export async function vehicleFor(user: Account, id: string): Promise<Vehicle> {
  const vehicle = await VehicleModel.findById(id);
  if (!vehicle || (user.role !== 'admin' && vehicle.ownerId !== user.id)) throw notFound('Vehicle');
  return vehicle;
}

/** A photo can be seen by whoever may see the record it belongs to. */
export async function checkPhotoAccess(user: Account, scope: string): Promise<void> {
  const [kind, id] = scope.split(':');
  if (kind === 'request') return void (await requestFor(user, id));
  if (kind === 'booking') return void (await bookingFor(user, id));
  if (kind === 'vehicle') return void (await vehicleFor(user, id));
  if (kind === 'garage') return; // shop pictures are shown to every signed-in user
  if (kind === 'user' && (id === user.id || user.role === 'admin')) return;
  if (kind === 'credential') {
    if (id === user.id || user.role === 'admin') return;
    const mechanic = user.role === 'garage' && (await findOne('mechanics', { user_id: id }));
    if (mechanic && mechanic.row.garage_id === (await myGarage(user)).id) return;
  }
  throw notFound('Photo');
}
