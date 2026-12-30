import { route } from '@/lib/auth';
import { notFound } from '@/lib/errors';
import { readProduct } from '@/lib/products';
import { deleteProduct, getProductById, updateProduct } from '@/models/productModel';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', async ({ user, params }) => {
  const product = await getProductById(params.id);
  if (!product || (!product.isActive && user.role !== 'admin')) throw notFound('Product');
  return product;
});

export const PUT = route(['admin'], async ({ params, body }) => {
  const product = await updateProduct(params.id, readProduct(body, true));
  if (!product) throw notFound('Product');
  return product;
});

export const DELETE = route(['admin'], ({ params }) => deleteProduct(params.id));
