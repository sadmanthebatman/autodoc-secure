import { route } from '@/lib/auth';
import { notFound } from '@/lib/errors';
import { number, text } from '@/lib/validate';
import { CartModel } from '@/models/cart.model';
import { getProductById } from '@/models/productModel';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', ({ user }) => CartModel.find(user.id));

export const POST = route('signed-in', async ({ user, body }) => {
  const product = await getProductById(text(body.productId, 'Product'));
  if (!product?.isActive) throw notFound('Product');
  await CartModel.add(user.id, product.id, Math.round(number(body.quantity ?? 1, 'Quantity', { min: 1, max: 100 })));
  return CartModel.find(user.id);
});

export const DELETE = route('signed-in', async ({ user }) => { await CartModel.clear(user.id); });
