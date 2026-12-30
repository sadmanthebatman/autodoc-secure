import 'server-only';
import { find, findOne, insert, remove, update, type SealedRecord } from '@/lib/db/sealed';
import type { MaintenanceRecord, Reminder, Vehicle, VehicleDocument } from '@/lib/types';
import { BookingModel } from './booking.model';

const DEFAULT_IMAGE = 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?w=800';
const DAY = 24 * 60 * 60 * 1000;

export type VehicleContent = Pick<Vehicle, 'make' | 'model' | 'year' | 'plate' | 'color' | 'vin' | 'mileage'> & { imageUrl?: string };

const toDocument = ({ id, createdAt, data }: SealedRecord): VehicleDocument => ({
  id, uploadedAt: createdAt.split('T')[0], type: data.type, name: data.name, expiryDate: data.expiryDate,
});

export function remindersFor(documents: VehicleDocument[]): Reminder[] {
  return documents
    .map((doc) => ({ doc, days: Math.ceil((new Date(doc.expiryDate).getTime() - Date.now()) / DAY) }))
    .filter(({ days }) => days <= 30)
    .map(({ doc, days }) => ({
      id: `rem-${doc.id}`, type: doc.type === 'insurance' ? 'insurance' : 'inspection', title: `${doc.name} Renewal Alert`,
      dueDate: doc.expiryDate, daysUntil: days, severity: days <= 15 ? 'urgent' : 'warning',
    }));
}

async function open({ id, row, data }: SealedRecord): Promise<Vehicle> {
  const documents = (await find('vehicle_documents', { vehicle_id: id })).map(toDocument);
  const maintenanceHistory: MaintenanceRecord[] = (await BookingModel.find({ vehicle_id: id }))
    .filter((booking) => booking.status !== 'pending' && booking.status !== 'cancelled')
    .map((booking) => ({
      id: `maint-${booking.id}`, date: booking.scheduledDate!, type: booking.serviceType,
      description: `${booking.serviceDescription} (Status: ${booking.status})`,
      cost: booking.price!, garageName: booking.garageName!, mileage: data.mileage,
    }));
  const imageUrl = data.imageUrl || DEFAULT_IMAGE;
  return {
    id, ownerId: row.owner_id, make: data.make, model: data.model, year: data.year, plate: data.plate, licensePlate: data.plate,
    color: data.color, vin: data.vin, mileage: data.mileage, currentMileage: data.mileage, imageUrl, image: imageUrl,
    documents, maintenanceHistory, reminders: remindersFor(documents),
  };
}

export const VehicleModel = {
  async find(where: { owner_id?: string } = {}): Promise<Vehicle[]> {
    return Promise.all((await find('vehicles', where)).map(open));
  },

  async findById(id: string): Promise<Vehicle | null> {
    const record = await findOne('vehicles', { id });
    return record && open(record);
  },

  async create(id: string, ownerId: string, data: VehicleContent): Promise<Vehicle> {
    return open((await insert('vehicles', { owner_id: ownerId }, data, id))!);
  },

  async update(id: string, data: VehicleContent): Promise<Vehicle | null> {
    const record = await update('vehicles', id, () => ({ data }));
    return record && open(record);
  },

  async addDocument(vehicleId: string, data: Pick<VehicleDocument, 'type' | 'name' | 'expiryDate'>): Promise<VehicleDocument> {
    return toDocument((await insert('vehicle_documents', { vehicle_id: vehicleId }, data))!);
  },

  async delete(id: string) {
    await remove('vehicle_documents', { vehicle_id: id });
    await remove('vehicles', { id });
  },
};
