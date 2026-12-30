import 'server-only';
import PDFDocument from 'pdfkit';
import type { Invoice } from './types';

/** Built in memory when somebody asks for it. No unencrypted copy is kept on disk. */
export function invoicePdf(invoice: Invoice): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50 });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk)).on('end', () => resolve(Buffer.concat(chunks))).on('error', reject);
    const money = (amount: number) => `$${amount.toFixed(2)}`;

    doc.fontSize(20).fillColor('#111827').text(invoice.garageName);
    doc.fontSize(10).fillColor('#6B7280').text([invoice.garageAddress, invoice.garagePhone].filter(Boolean).join('  |  '));
    doc.moveDown();
    doc.fontSize(16).fillColor('#606BDF').text(`Invoice ${invoice.invoiceNumber}`, { align: 'right' });
    doc.fontSize(10).fillColor('#4B5563').text(`Issued ${invoice.issuedDate}`, { align: 'right' });
    doc.moveDown();
    doc.fontSize(12).fillColor('#111827').text(`Bill to: ${invoice.customerName}`);
    doc.fontSize(10).fillColor('#4B5563').text(`Vehicle: ${invoice.vehicleName}`);
    doc.moveDown();
    for (const item of invoice.items) doc.fontSize(10).fillColor('#374151').text(`${item.description}: ${money(item.total)}`);
    doc.moveDown();
    doc.text(`Subtotal: ${money(invoice.subtotal)}`, { align: 'right' }).text(`Tax: ${money(invoice.tax)}`, { align: 'right' });
    doc.fontSize(14).fillColor('#111827').text(`Total: ${money(invoice.total)}`, { align: 'right' });
    if (invoice.warrantyMonths) {
      doc.moveDown().fontSize(10).fillColor('#059669').text(`Warranty: ${invoice.warrantyMonths} month(s), until ${invoice.warrantyExpiry}`);
    }
    doc.end();
  });
}
