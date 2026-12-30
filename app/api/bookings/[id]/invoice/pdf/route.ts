import { NextResponse } from 'next/server';
import { bookingFor } from '@/lib/access';
import { route } from '@/lib/auth';
import { notFound } from '@/lib/errors';
import { invoicePdf } from '@/lib/invoice-pdf';
import { InvoiceModel } from '@/models/invoice.model';

export const dynamic = 'force-dynamic';

export const GET = route('signed-in', async ({ user, params }) => {
  const invoice = await InvoiceModel.findByBooking((await bookingFor(user, params.id)).id);
  if (!invoice) throw notFound('Invoice');
  return new NextResponse(await invoicePdf(invoice), { headers: { 'Content-Type': 'application/pdf' } });
});
