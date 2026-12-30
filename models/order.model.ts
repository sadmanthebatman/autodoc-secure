import 'server-only';
import { sql } from '@/lib/db';
import { newId } from '@/lib/ids';
import type { CartItem, Order, OrderStatus } from '@/lib/types';
import { CartModel } from './cart.model';
import { UserModel } from './user.model';

async function open(rows: Record<string, any>[]): Promise<Order[]> {
  if (!rows.length) return [];
  const items = await sql`
    SELECT oi.*, p.name, p.image, p.category FROM order_items oi JOIN products p ON oi.product_id = p.id
    WHERE oi.order_id = ANY(${rows.map((row) => row.id)})`;
  return Promise.all(rows.map(async (o) => {
    const user = await UserModel.findById(o.user_id);
    return {
      id: o.id, userId: o.user_id, userName: user?.name ?? 'Customer', userEmail: user?.email ?? '', status: o.status,
      totalCents: o.total_cents, stripeCheckoutSessionId: o.stripe_checkout_session_id, stripePaymentIntentId: o.stripe_payment_intent_id,
      createdAt: o.created_at, updatedAt: o.updated_at,
      items: items.filter((item) => item.order_id === o.id).map((item) => ({
        id: item.id, orderId: o.id, productId: item.product_id, productName: item.name, productImage: item.image,
        productCategory: item.category, quantity: item.quantity, priceCentsAtPurchase: item.price_cents_at_purchase,
      })),
    };
  }));
}

export const OrderModel = {
  findAll: async () => open(await sql`SELECT * FROM orders ORDER BY created_at DESC`),
  findByUser: async (userId: string) => open(await sql`SELECT * FROM orders WHERE user_id = ${userId} ORDER BY created_at DESC`),
  findBySession: async (sessionId: string) =>
    (await open(await sql`SELECT * FROM orders WHERE stripe_checkout_session_id = ${sessionId}`))[0] ?? null,

  async create(userId: string, cart: CartItem[]): Promise<string> {
    const id = newId('ord');
    const total = cart.reduce((sum, item) => sum + item.product.priceCents * item.quantity, 0);
    await sql`INSERT INTO orders (id, user_id, total_cents) VALUES (${id}, ${userId}, ${total})`;
    for (const item of cart) {
      await sql`INSERT INTO order_items (id, order_id, product_id, quantity, price_cents_at_purchase)
        VALUES (${newId('item')}, ${id}, ${item.productId}, ${item.quantity}, ${item.product.priceCents})`;
    }
    return id;
  },

  setSession: (id: string, sessionId: string) => sql`UPDATE orders SET stripe_checkout_session_id = ${sessionId} WHERE id = ${id}`,

  setStatus: async (id: string, status: OrderStatus) =>
    (await open(await sql`UPDATE orders SET status = ${status}, updated_at = now() WHERE id = ${id} RETURNING *`))[0] ?? null,

  /** Marks the order as paid. Only the first call takes the items out of stock. */
  async fulfill(sessionId: string, paymentId: string) {
    const [paid] = await sql`UPDATE orders SET status = 'PAID', stripe_payment_intent_id = ${paymentId}, updated_at = now()
      WHERE stripe_checkout_session_id = ${sessionId} AND status = 'PENDING' RETURNING id, user_id`;
    if (paid) {
      await sql`UPDATE products p SET stock_quantity = GREATEST(0, p.stock_quantity - oi.quantity)
        FROM order_items oi WHERE oi.product_id = p.id AND oi.order_id = ${paid.id}`;
      await CartModel.clear(paid.user_id);
    }
    return OrderModel.findBySession(sessionId);
  },
};
