import 'server-only';
import { find, findOne, insert, update, type SealedRecord } from '@/lib/db/sealed';
import type { BookingMessage, BookingStatus, ServiceBooking, TimelineEvent, Role } from '@/lib/types';

const STAGES: { status: BookingStatus; label: string; description: string }[] = [
  { status: 'pending', label: 'Booking Request Placed', description: 'Request submitted to garage' },
  { status: 'accepted', label: 'Garage Confirmed & Scheduled', description: 'Garage confirmed the booking' },
  { status: 'in_progress', label: 'Active Repair & Diagnostic', description: 'Repair and diagnostics under way' },
  { status: 'customer_approved', label: 'Customer Approved Repair', description: 'Customer checked the photos and approved the work' },
  { status: 'completed', label: 'Quality Verification & Handover', description: 'Invoice & warranty generated' },
];

function timeline(status: BookingStatus, times: Record<string, string>): TimelineEvent[] {
  const reached = STAGES.findIndex((stage) => stage.status === status);
  return STAGES.map((stage, i) => ({ id: `t${i + 1}`, ...stage, timestamp: times[stage.status] ?? '', completed: i <= reached }));
}

const open = ({ id, createdAt, row, data }: SealedRecord): ServiceBooking => ({
  id, requestId: row.request_id, vehicleId: row.vehicle_id, customerId: row.customer_id, garageId: row.garage_id,
  mechanicId: row.mechanic_id ?? undefined, status: row.status, createdAt: createdAt.split('T')[0],
  vehicleName: data.vehicleName, customerName: data.customerName, customerPhone: data.customerPhone, garageName: data.garageName,
  mechanicName: data.mechanicName, serviceType: data.serviceType, serviceTitle: data.serviceTitle ?? data.serviceType,
  serviceDescription: data.serviceDescription, price: data.price, cost: data.price, scheduledDate: data.scheduledDate,
  beforePhotos: data.beforePhotos, afterPhotos: data.afterPhotos, warrantyDays: data.warrantyDays,
  timeline: timeline(row.status, { pending: createdAt, ...data.times }),
});

export interface NewBooking {
  requestId: string; vehicleId: string; vehicleName: string; customerId: string; customerName: string; customerPhone?: string;
  garageId: string; garageName: string; serviceTitle: string; serviceType: string; serviceDescription: string;
  price: number; warrantyDays: number; status: BookingStatus;
}

export const BookingModel = {
  async find(where: { customer_id?: string; garage_id?: string; mechanic_id?: string; vehicle_id?: string } = {}) {
    return (await find('service_bookings', where)).map(open);
  },

  async findById(id: string) {
    const record = await findOne('service_bookings', { id });
    return record && open(record);
  },

  /** Returns null when the repair request was booked already. */
  async create({ requestId, vehicleId, customerId, garageId, status, ...data }: NewBooking) {
    const record = await insert(
      'service_bookings',
      { request_id: requestId, vehicle_id: vehicleId, customer_id: customerId, garage_id: garageId, mechanic_id: null, status },
      { ...data, scheduledDate: new Date().toISOString().split('T')[0], beforePhotos: [], afterPhotos: [], times: {} }
    );
    return record && open(record);
  },

  /** `check` runs against the newest version and may refuse the change by throwing. */
  async update(
    id: string,
    change: { status?: BookingStatus; mechanicId?: string | null; mechanicName?: string; beforePhotos?: string[]; afterPhotos?: string[] },
    check: (current: ServiceBooking) => void = () => {}
  ) {
    const { status, mechanicId, ...data } = change;
    const record = await update('service_bookings', id, (current) => {
      check(open(current));
      return {
        row: { ...(status && { status }), ...(mechanicId !== undefined && { mechanic_id: mechanicId }) },
        data: { ...data, ...(status && { times: { ...current.data.times, [status]: new Date().toISOString() } }) },
      };
    });
    return record && open(record);
  },

  async messages(bookingId: string): Promise<BookingMessage[]> {
    const records = await find('booking_messages', { booking_id: bookingId });
    return records.reverse().map(({ id, createdAt, row, data }) => ({
      id, createdAt, bookingId, senderId: row.sender_id, senderName: data.senderName, senderRole: data.senderRole, text: data.text,
    }));
  },

  async addMessage(bookingId: string, sender: { id: string; name: string; role: Role }, text: string): Promise<BookingMessage> {
    const data = { senderName: sender.name, senderRole: sender.role, text };
    const record = (await insert('booking_messages', { booking_id: bookingId, sender_id: sender.id }, data))!;
    return { id: record.id, createdAt: record.createdAt, bookingId, senderId: sender.id, ...data };
  },
};
