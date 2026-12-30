import { api, apiOr } from '@/lib/api';
import type { Booking, BookingMessage, BookingStatus, ServiceRequest } from '@/lib/types';

// The server takes the user from the session. The ids in these signatures only tell pages when to load.
export const getRequests = (_ownerId: string) => apiOr<ServiceRequest[]>('/api/requests', []);
export const getOpenRequestsNearby = (_garageId: string) => apiOr<ServiceRequest[]>('/api/requests', []);
export const getRequest = (id: string) => apiOr<ServiceRequest | null>(`/api/requests/${id}`, null);
export const createRequest = (data: Partial<ServiceRequest>) => api<ServiceRequest>('/api/requests', 'POST', data);
export const updateRequest = (id: string, data: Partial<ServiceRequest>) => api<ServiceRequest>(`/api/requests/${id}`, 'PUT', data);
export const acceptQuote = (requestId: string, quoteId: string) => api<Booking>(`/api/requests/${requestId}/accept`, 'POST', { quoteId });

export const getBookings = (_customerId: string) => apiOr<Booking[]>('/api/bookings', []);
export const getBookingsByGarage = (_garageId: string) => apiOr<Booking[]>('/api/bookings', []);
export const getBookingsByMechanic = (_mechanic: string) => apiOr<Booking[]>('/api/bookings', []);
export const getBooking = (id: string) => apiOr<Booking | null>(`/api/bookings/${id}`, null);
export const updateBookingStatus = (id: string, status: BookingStatus) => api<Booking>(`/api/bookings/${id}`, 'PUT', { status });
export const uploadBeforeAfterPhotos = (id: string, type: 'before' | 'after', photos: string[]) =>
  api<Booking>(`/api/bookings/${id}`, 'PUT', { [type === 'before' ? 'beforePhotos' : 'afterPhotos']: photos });

export const getBookingMessages = (id: string) => apiOr<BookingMessage[]>(`/api/bookings/${id}/messages`, []);
export const sendBookingMessage = (id: string, text: string) => api<BookingMessage>(`/api/bookings/${id}/messages`, 'POST', { text });
