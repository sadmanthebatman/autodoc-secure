import { api, apiOr } from '@/lib/api';
import type { User } from '@/lib/types';

export const getCurrentUser = () => apiOr<User | null>('/api/auth/me', null);
export const updateProfile = (data: Partial<User>) => api<User>('/api/auth/me', 'PUT', data);
