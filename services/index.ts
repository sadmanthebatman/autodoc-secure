export { getVehicles, getVehicle, createVehicle, updateVehicle } from './vehicle-service';
export { getRequests, getRequest, createRequest, updateRequest, getBookings, getBookingsByGarage, getBookingsByMechanic, getBooking, acceptQuote, updateBookingStatus, uploadBeforeAfterPhotos, getOpenRequestsNearby, getBookingMessages, sendBookingMessage } from './request-service';
export { getGarageByOwner, updateGarageProfile, getGarageAnalytics, getGarageReviews, getInvoice, getInvoiceByBooking, submitReview } from './garage-service';
export { getAdminStats, getUsers } from './admin-service';
export { getCurrentUser, updateProfile } from './auth-service';
export * from './shop-service';
