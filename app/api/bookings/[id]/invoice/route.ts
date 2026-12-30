import { bookingFor, myGarage } from '@/lib/access';
import { route } from '@/lib/auth';
import { HttpError, invalid, notFound } from '@/lib/errors';
import { number, text } from '@/lib/validate';
import { InvoiceModel } from '@/models/invoice.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', async ({ user, params }) => {
  const invoice = await InvoiceModel.findByBooking((await bookingFor(user, params.id)).id);
  if (!invoice) throw notFound('Invoice');
  return invoice;
});

export const POST = route(['garage'], async ({ user, params, body }) => {
  const booking = await bookingFor(user, params.id);
  if (booking.status !== 'customer_approved' && booking.status !== 'completed') {
    throw new HttpError(409, 'The customer must approve the repair before an invoice can be issued.');
  }
  const parts = body.parts ?? [];
  if (!Array.isArray(parts) || parts.length > 50) throw invalid('An invoice can list at most 50 parts');
  return InvoiceModel.issue(booking, await myGarage(user), {
    laborCostCents: Math.round(number(body.laborCostCents, 'Labor cost', { max: 1_000_000_000 })),
    parts: parts.map((part) => ({ name: text(part?.name, 'Part name'), costCents: Math.round(number(part?.costCents, 'Part cost', { max: 1_000_000_000 })) })),
    warrantyMonths: Math.round(number(body.warrantyMonths ?? 0, 'Warranty', { max: 120 })),
  });
});
