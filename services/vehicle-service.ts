import { api, apiOr } from '@/lib/api';
import type { Vehicle } from '@/lib/types';

export const getVehicles = (_ownerId: string) => apiOr<Vehicle[]>('/api/vehicles', []);
export const getVehicle = (id: string) => apiOr<Vehicle | null>(`/api/vehicles/${id}`, null);
export const createVehicle = (data: Partial<Vehicle>) => api<Vehicle>('/api/vehicles', 'POST', data);
export const updateVehicle = (id: string, data: Partial<Vehicle>) => api<Vehicle>(`/api/vehicles/${id}`, 'PUT', data);
