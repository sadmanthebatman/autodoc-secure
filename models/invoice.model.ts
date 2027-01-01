import 'server-only';
import { findOne, insert, update, type SealedRecord } from '@/lib/db/sealed';
import type { Garage, Invoice, ServiceBooking } from '@/lib/types';

const TAX_RATE = 0.08;
const cents = (amount: number) => Math.round(amount * 100);

export interface InvoiceInput {
  laborCostCents: number;
  parts: { name: string; costCents: number }[];
  warrantyMonths: number;
}

const open = ({ id, createdAt, row, data }: SealedRecord): Invoice => ({
  id, bookingId: row.booking_id, issuedAt: createdAt, ...data, pdfUrl: `/api/bookings/${row.booking_id}/invoice/pdf`,
} as Invoice);

function content(booking: ServiceBooking, garage: Garage | null, input: InvoiceInput, issued: Date) {
  const items = [{ name: `${booking.serviceType} - Diagnostic & Labor`, costCents: input.laborCostCents }, ...input.parts]
    .map(({ name, costCents }, i) => ({ id: `item-${i + 1}`, description: name, quantity: 1, unitPrice: costCents / 100, total: costCents / 100 }));
  const subtotalCents = input.laborCostCents + input.parts.reduce((sum, part) => sum + part.costCents, 0);
  const taxCents = Math.round(subtotalCents * TAX_RATE);
  const expiry = new Date(issued);
  expiry.setMonth(expiry.getMonth() + input.warrantyMonths);
  return {
    ...input, items, subtotal: subtotalCents / 100, tax: taxCents / 100, total: (subtotalCents + taxCents) / 100,
    totalCents: subtotalCents + taxCents, garageName: booking.garageName!, garageAddress: garage?.address ?? '', garagePhone: garage?.phone ?? '',
    customerName: booking.customerName!, vehicleName: booking.vehicleName!, issuedDate: issued.toISOString().split('T')[0],
    warrantyDays: Math.round(input.warrantyMonths * 30), warrantyExpiry: expiry.toISOString().split('T')[0], warrantyExpiresAt: expiry.toISOString(),
  };
}

export const InvoiceModel = {
  async findByBooking(bookingId: string) {
    const record = await findOne('invoices', { booking_id: bookingId });
    return record && open(record);
  },

  /** Issues the invoice, or corrects the one that exists. */
  async issue(booking: ServiceBooking, garage: Garage | null, input: InvoiceInput, issued = new Date()): Promise<Invoice> {
    const data = content(booking, garage, input, issued);
    const invoiceNumber = `INV-${issued.getFullYear()}-${booking.id.slice(-8).toUpperCase()}`;
    const created = await insert('invoices', { booking_id: booking.id }, { ...data, invoiceNumber }, undefined, issued);
    if (created) return open(created);
    const existing = (await findOne('invoices', { booking_id: booking.id }))!;
    return open((await update('invoices', existing.id, () => ({ data })))!);
  },

  /** The invoice that is issued automatically when a job is completed. */
  issueDefault: (booking: ServiceBooking, garage: Garage | null) =>
    InvoiceModel.issue(booking, garage, {
      laborCostCents: cents(booking.price ?? 0), parts: [], warrantyMonths: Math.round((booking.warrantyDays ?? 90) / 30),
    }),
};
