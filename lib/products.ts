import { number, text } from './validate';

/** With `partial`, fields that were not sent are left out, so they keep their value. */
export function readProduct(body: Record<string, any>, partial = false) {
  const has = (field: string) => !partial || body[field] !== undefined;
  return {
    ...(has('name') && { name: text(body.name, 'Name') }),
    ...(has('description') && { description: text(body.description, 'Description', { max: 2000 }) }),
    ...(has('category') && { category: text(body.category, 'Category', { max: 100 }) }),
    ...(has('priceCents') && { priceCents: number(body.priceCents, 'Price') }),
    ...(has('stockQuantity') && { stockQuantity: Math.round(number(body.stockQuantity ?? 0, 'Stock')) }),
    ...(has('image') && { image: text(body.image, 'Image', { max: 500, optional: true }) }),
    ...(body.isActive !== undefined && { isActive: Boolean(body.isActive) }),
  };
}
