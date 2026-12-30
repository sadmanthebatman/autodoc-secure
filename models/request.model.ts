import 'server-only';
import { find, findOne, insert, update, type SealedRecord } from '@/lib/db/sealed';
import type { Quote, ServiceRequest } from '@/lib/types';
import { GarageModel } from './garage.model';

export type RequestContent = Pick<ServiceRequest, 'title' | 'description' | 'category' | 'location' | 'urgency' | 'photos'>;

async function open(records: SealedRecord[]): Promise<ServiceRequest[]> {
  const quotes = records.length ? await find('quotes', { request_id: records.map((record) => record.id) }) : [];
  const garageIds = Array.from(new Set(quotes.map((quote) => quote.row.garage_id as string)));
  const stats = new Map(await Promise.all(garageIds.map(async (id) => [id, await GarageModel.reviewStats(id)] as const)));

  const toQuote = ({ id, createdAt, row, data }: SealedRecord): Quote => ({
    id, createdAt: createdAt.split('T')[0], garageId: row.garage_id, garageName: data.garageName, garageVerified: true,
    garageRating: stats.get(row.garage_id)!.rating, garageReviewCount: stats.get(row.garage_id)!.reviewCount,
    price: data.price, eta: data.eta, etaHours: 24, notes: data.notes, warrantyDays: data.warrantyDays,
  });

  return records.map(({ id, createdAt, row, data }) => ({
    id, createdAt: createdAt.split('T')[0], vehicleId: row.vehicle_id, ownerId: row.owner_id, status: row.status,
    acceptedQuoteId: row.accepted_quote_id ?? undefined, vehicleName: data.vehicleName, ownerName: data.ownerName,
    title: data.title, description: data.description, category: data.category, location: data.location,
    urgency: data.urgency, photos: data.photos,
    quotes: quotes.filter((quote) => quote.row.request_id === id).map(toQuote),
  }));
}

export const RequestModel = {
  async find(where: { owner_id?: string } = {}) {
    return open(await find('service_requests', where));
  },

  async findById(id: string): Promise<ServiceRequest | null> {
    const record = await findOne('service_requests', { id });
    return record && (await open([record]))[0];
  },

  async create(
    row: { id: string; ownerId: string; vehicleId: string; status: 'open' | 'booked' },
    data: RequestContent & { vehicleName: string; ownerName: string }
  ) {
    const record = await insert(
      'service_requests',
      { owner_id: row.ownerId, vehicle_id: row.vehicleId, status: row.status, accepted_quote_id: null },
      data,
      row.id
    );
    return (await open([record!]))[0];
  },

  /** `check` runs against the newest version and may refuse the change by throwing. */
  async update(
    id: string,
    change: Partial<RequestContent> & { status?: ServiceRequest['status']; acceptedQuoteId?: string },
    check: (status: ServiceRequest['status']) => void = () => {}
  ) {
    const { status, acceptedQuoteId, ...data } = change;
    const record = await update('service_requests', id, ({ row }) => {
      check(row.status);
      return { row: { ...(status && { status }), ...(acceptedQuoteId && { accepted_quote_id: acceptedQuoteId }) }, data };
    });
    return record && (await open([record]))[0];
  },

  addQuote: (requestId: string, garageId: string, data: Pick<Quote, 'garageName' | 'price' | 'eta' | 'notes' | 'warrantyDays'>) =>
    insert('quotes', { request_id: requestId, garage_id: garageId }, data),
};
