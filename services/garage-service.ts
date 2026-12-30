import { api, apiOr } from '@/lib/api';
import type { Garage, GarageAnalytics, Invoice, Review } from '@/lib/types';

type ReviewStats = { rating: number; reviewCount: number; reviews: Review[] };

export const getGarageByOwner = (_ownerId: string) => apiOr<Garage | null>('/api/garage/profile', null);
export const updateGarageProfile = (data: Partial<Garage>) => api<Garage>('/api/garage/profile', 'POST', data);
export const getGarageAnalytics = (_garageId: string) => api<GarageAnalytics>('/api/garage/analytics');
export const getGarageReviews = (garageId: string) =>
  apiOr<ReviewStats>(`/api/reviews?garageId=${encodeURIComponent(garageId)}`, { rating: 0, reviewCount: 0, reviews: [] });
export const getInvoice = (bookingId: string) => apiOr<Invoice | null>(`/api/bookings/${bookingId}/invoice`, null);
export const getInvoiceByBooking = getInvoice;
export const submitReview = (bookingId: string, garageRating: number, mechanicRating: number | undefined, comment: string) =>
  api<Review>('/api/reviews', 'POST', { bookingId, garageRating, mechanicRating, comment });
