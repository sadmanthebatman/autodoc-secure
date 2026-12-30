import { route } from '@/lib/auth';
import { invalid } from '@/lib/errors';
import { newId } from '@/lib/ids';
import { SIMULATED, stripe } from '@/lib/stripe';
import { CartModel } from '@/models/cart.model';
import { OrderModel } from '@/models/order.model';

export const dynamic = 'force-dynamic';

export const POST = route('signed-in', async ({ user, req }) => {
  const cart = await CartModel.find(user.id);
  if (!cart.length) throw invalid('Your cart is empty');
  const orderId = await OrderModel.create(user.id, cart);
  const site = process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin;
  const client = stripe();

  if (!client) {
    const sessionId = newId(SIMULATED);
    await OrderModel.setSession(orderId, sessionId);
    return { url: `${site}/checkout/success?session_id=${sessionId}&mock=true`, orderId };
  }
  const session = await client.checkout.sessions.create({
    mode: 'payment',
    line_items: cart.map(({ product, quantity }) => ({
      quantity, price_data: { currency: 'usd', unit_amount: product.priceCents, product_data: { name: product.name } },
    })),
    success_url: `${site}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/checkout/cancel`,
    client_reference_id: orderId,
  });
  await OrderModel.setSession(orderId, session.id);
  return { url: session.url, orderId };
});
