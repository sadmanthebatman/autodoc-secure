import { route } from '@/lib/auth';
import { readProduct } from '@/lib/products';
import { createProduct, listActiveProducts, listAllProducts } from '@/models/productModel';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', ({ user, req }) => {
  const { searchParams } = req.nextUrl;
  if (searchParams.get('admin') === 'true' && user.role === 'admin') return listAllProducts();
  return listActiveProducts(searchParams.get('category'), searchParams.get('search'));
});

export const POST = route(['admin'], ({ body }) => createProduct(readProduct(body)));
