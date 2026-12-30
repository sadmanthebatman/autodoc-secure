import { api } from '@/lib/api';
import type { AdminStats, User } from '@/lib/types';

export const getAdminStats = () => api<AdminStats>('/api/admin/stats');
export const getUsers = () => api<User[]>('/api/admin/users');
