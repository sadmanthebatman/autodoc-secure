import { api, apiOr } from '@/lib/api';
import type { CartItem, Order, Product } from '@/lib/types';

export function getProducts(category?: string | null, search?: string | null, admin = false) {
  const params = new URLSearchParams();
  if (category && category.toLowerCase() !== 'all') params.set('category', category);
  if (search?.trim()) params.set('search', search.trim());
  if (admin) params.set('admin', 'true');
  return apiOr<Product[]>(`/api/products?${params}`, []);
}
export const getProduct = (id: string) => apiOr<Product | null>(`/api/products/${id}`, null);
export const createProduct = (data: Partial<Product>) => api<Product>('/api/products', 'POST', data);
export const updateProduct = (id: string, data: Partial<Product>) => api<Product>(`/api/products/${id}`, 'PUT', data);
export const deleteProduct = (id: string) => api<boolean>(`/api/products/${id}`, 'DELETE');

// The server takes the user from the session. The ids in these signatures only tell pages when to load.
export const getCart = (_userId: string) => apiOr<CartItem[]>('/api/cart', []);
export const addToCart = (_userId: string, productId: string, quantity = 1) => api<CartItem[]>('/api/cart', 'POST', { productId, quantity });
export const updateCartItemQuantity = (id: string, quantity: number) => api(`/api/cart/${id}`, 'PUT', { quantity });
export const removeCartItem = (id: string) => api(`/api/cart/${id}`, 'DELETE');
export const clearCart = (_userId: string) => api('/api/cart', 'DELETE');

export const createCheckoutSession = (_userId: string) => api<{ url: string; orderId: string }>('/api/checkout/create-session', 'POST', {});
export const getMyOrders = (_userId: string) => apiOr<Order[]>('/api/orders', []);
export const getAllOrders = () => apiOr<Order[]>('/api/orders?all=true', []);
export const confirmPayment = (sessionId: string) => api<Order>('/api/orders', 'POST', { sessionId }).catch(() => null);
