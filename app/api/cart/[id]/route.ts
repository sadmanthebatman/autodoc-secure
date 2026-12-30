import { route } from '@/lib/auth';
import { number } from '@/lib/validate';
import { CartModel } from '@/models/cart.model';

export const dynamic = 'force-dynamic';

export const PUT = route('signed-in', async ({ user, params, body }) => {
  const quantity = Math.round(number(body.quantity, 'Quantity', { max: 100 }));
  if (quantity) await CartModel.setQuantity(user.id, params.id, quantity);
  else await CartModel.remove(user.id, params.id);
});

export const DELETE = route('signed-in', async ({ user, params }) => { await CartModel.remove(user.id, params.id); });
