import 'server-only';
import { find, findOne, insert, update, type SealedRecord } from '@/lib/db/sealed';
import type { Garage, Review, VerificationItem } from '@/lib/types';
import type { Account } from './user.model';

const DEFAULT_IMAGE = 'https://images.unsplash.com/photo-1613214149922-f1809c99b414?w=800';

export const toReview = ({ id, createdAt, row, data }: SealedRecord): Review => ({
  id, createdAt, bookingId: row.booking_id, garageId: row.garage_id, garageName: data.garageName,
  customerName: data.customerName, garageRating: data.garageRating, mechanicRating: data.mechanicRating, comment: data.comment,
});

async function open(record: SealedRecord): Promise<Garage> {
  const { id, row, data } = record;
  const { rating, reviewCount, reviews } = await GarageModel.reviewStats(id);
  return {
    id, ownerId: row.owner_id, name: data.name, address: data.address, phone: data.phone, email: data.email,
    specialties: data.specialties, imageUrl: data.imageUrl || DEFAULT_IMAGE, coverUrl: data.coverUrl || DEFAULT_IMAGE,
    verified: true, rating, reviewCount, reviews, openRequests: 0, completedJobs: 0, yearsActive: 1,
  };
}

export const GarageModel = {
  async reviewStats(garageId: string): Promise<{ rating: number; reviewCount: number; reviews: Review[] }> {
    const reviews = (await find('reviews', { garage_id: garageId })).map(toReview);
    const total = reviews.reduce((sum, review) => sum + review.garageRating, 0);
    return { rating: reviews.length ? Math.round((total / reviews.length) * 10) / 10 : 0, reviewCount: reviews.length, reviews };
  },

  async findAll(): Promise<Garage[]> {
    const garages = await Promise.all((await find('garages')).map(open));
    return garages.sort((a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount);
  },

  async findById(id: string): Promise<Garage | null> {
    const record = await findOne('garages', { id });
    return record && open(record);
  },

  /** Every garage owner has one garage. It is created with starting details the first time it is needed. */
  async forOwner(owner: Account): Promise<Garage> {
    const existing = await findOne('garages', { owner_id: owner.id });
    if (existing) return open(existing);
    await insert('garages', { owner_id: owner.id }, {
      name: `${owner.name}'s Auto Repair`, address: owner.location || 'Address not set', phone: owner.phone || '', email: owner.email,
      specialties: ['General Maintenance'],
    });
    return open((await findOne('garages', { owner_id: owner.id }))!);
  },

  async update(id: string, data: Partial<Pick<Garage, 'name' | 'address' | 'phone' | 'email' | 'specialties' | 'imageUrl' | 'coverUrl'>>) {
    const record = await update('garages', id, () => ({ data }));
    return record && open(record);
  },

  async findVerifications(): Promise<VerificationItem[]> {
    return (await find('verifications', { status: 'pending' })).map(({ id, createdAt, row, data }) => ({
      id, status: row.status, type: data.type, name: data.name, email: data.email, submittedAt: createdAt,
      documents: data.documents, location: data.location, specialties: data.specialties, rejectionReason: data.rejectionReason,
    }));
  },

  setVerification(id: string, status: 'approved' | 'rejected', rejectionReason?: string) {
    return update('verifications', id, () => ({ row: { status }, data: { rejectionReason } }));
  },
};
