import 'server-only';
import { sql } from '@/lib/db';
import { newId } from '@/lib/ids';
import type { CartItem } from '@/lib/types';

export const CartModel = {
  async find(userId: string): Promise<CartItem[]> {
    const rows = await sql`
      SELECT c.id, c.product_id, c.quantity, p.name, p.description, p.price_cents, p.category, p.image, p.stock_quantity
      FROM cart_items c JOIN products p ON c.product_id = p.id
      WHERE c.user_id = ${userId} AND p.is_active ORDER BY c.created_at DESC`;
    return rows.map((r) => ({
      id: r.id, userId, productId: r.product_id, quantity: r.quantity,
      product: {
        id: r.product_id, name: r.name, description: r.description, priceCents: r.price_cents, category: r.category,
        image: r.image, stockQuantity: r.stock_quantity, isActive: true,
      },
    }));
  },

  add: (userId: string, productId: string, quantity: number) => sql`
    INSERT INTO cart_items (id, user_id, product_id, quantity) VALUES (${newId('cart')}, ${userId}, ${productId}, ${quantity})
    ON CONFLICT (user_id, product_id) DO UPDATE SET quantity = cart_items.quantity + EXCLUDED.quantity`,

  // Every change names the user too, so nobody can edit another user's cart.
  setQuantity: (userId: string, id: string, quantity: number) =>
    sql`UPDATE cart_items SET quantity = ${quantity} WHERE id = ${id} AND user_id = ${userId}`,
  remove: (userId: string, id: string) => sql`DELETE FROM cart_items WHERE id = ${id} AND user_id = ${userId}`,
  clear: (userId: string) => sql`DELETE FROM cart_items WHERE user_id = ${userId}`,
};
