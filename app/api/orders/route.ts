import { route } from '@/lib/auth';
import { forbidden, notFound } from '@/lib/errors';
import { SIMULATED, stripe } from '@/lib/stripe';
import { oneOf, text } from '@/lib/validate';
import { OrderModel } from '@/models/order.model';

export const dynamic = 'force-dynamic';

/** ?all=true lists every order (admin). ?sessionId= finds the order that was just paid. */
export const GET = route('signed-in', async ({ user, req }) => {
  const { searchParams } = req.nextUrl;
  if (searchParams.get('all') === 'true') {
    if (user.role !== 'admin') throw forbidden();
    return OrderModel.findAll();
  }
  const sessionId = searchParams.get('sessionId');
  if (!sessionId) return OrderModel.findByUser(user.id);
  const order = await OrderModel.findBySession(sessionId);
  if (order?.userId !== user.id) throw notFound('Order');
  return order;
});

/** Confirms a simulated payment. Real payments are confirmed only by Stripe's signed webhook. */
export const POST = route('signed-in', async ({ user, body }) => {
  const sessionId = text(body.sessionId, 'Session');
  const order = await OrderModel.findBySession(sessionId);
  if (order?.userId !== user.id) throw notFound('Order');
  if (stripe() || !sessionId.startsWith(SIMULATED)) return order;
  return OrderModel.fulfill(sessionId, 'simulated');
});

export const PUT = route(['admin'], async ({ body }) => {
  const status = oneOf(body.status, ['PENDING', 'PAID', 'FAILED', 'SHIPPED', 'DELIVERED', 'CANCELLED'] as const, 'Status');
  const order = await OrderModel.setStatus(text(body.orderId, 'Order'), status);
  if (!order) throw notFound('Order');
  return order;
});
