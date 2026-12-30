import 'server-only';
import { find, findOne, insert, update, type SealedRecord } from '@/lib/db/sealed';
import { forbidden, HttpError, notFound } from '@/lib/errors';
import type { Garage, Mechanic } from '@/lib/types';
import { UserModel } from './user.model';

async function open({ id, createdAt, row, data }: SealedRecord): Promise<Mechanic> {
  const user = await UserModel.findById(row.user_id);
  const garage = row.garage_id ? await findOne('garages', { id: row.garage_id }) : null;
  return {
    id, createdAt, userId: row.user_id, userName: user?.name ?? 'Mechanic', userEmail: user?.email ?? '', userPhone: user?.phone ?? '',
    garageId: row.garage_id, garageName: garage?.data.name ?? '', applicationStatus: row.application_status,
    specialization: data.specialization, credentialUrl: data.credentialUrl ?? '', pendingCredentialUrl: data.credentialUrl ?? '',
    rating: 0, totalReviews: 0,
  };
}

const byName = (a: Mechanic, b: Mechanic) => a.userName!.localeCompare(b.userName!);

/** Creates the mechanic's record, or changes the existing one. */
async function save(userId: string, change: (current: SealedRecord) => { row?: object; data?: object }): Promise<Mechanic> {
  await insert('mechanics', { user_id: userId, garage_id: null, application_status: 'NOT_SUBMITTED' }, { specialization: 'General Repair' });
  const current = (await findOne('mechanics', { user_id: userId }))!;
  return open((await update('mechanics', current.id, change))!);
}

export const MechanicModel = {
  async findByUserId(userId: string) {
    const record = await findOne('mechanics', { user_id: userId });
    return record && open(record);
  },

  async findAll() {
    return (await Promise.all((await find('mechanics')).map(open))).sort(byName);
  },

  async findByGarage(garageId: string, applicationStatus: 'PENDING' | 'ACCEPTED') {
    const records = await find('mechanics', { garage_id: garageId, application_status: applicationStatus });
    return (await Promise.all(records.map(open))).sort(byName);
  },

  saveCredential: (userId: string, credentialUrl: string) => save(userId, () => ({ data: { credentialUrl } })),

  applyToGarage: (userId: string, garageId: string, specialization: string, credentialUrl?: string) =>
    save(userId, ({ row, data }) => {
      if (row.application_status === 'PENDING') throw new HttpError(409, 'You already have an application under review.');
      if (row.application_status === 'ACCEPTED') throw new HttpError(409, 'You already work at a garage.');
      return {
        row: { garage_id: garageId, application_status: 'PENDING' },
        data: { specialization, credentialUrl: credentialUrl ?? data.credentialUrl },
      };
    }),

  /** `garage` is the signed-in owner's own garage. */
  async decide(mechanicId: string, garage: Garage, accept: boolean) {
    const record = await update('mechanics', mechanicId, ({ row }) => {
      if (row.garage_id !== garage.id) throw forbidden('This application was sent to another garage.');
      if (row.application_status !== 'PENDING') throw new HttpError(409, 'This application was already decided.');
      return { row: accept ? { application_status: 'ACCEPTED' } : { application_status: 'REJECTED', garage_id: null } };
    });
    if (!record) throw notFound('Application');
    return open(record);
  },

  assignByAdmin: (userId: string, garageId: string) =>
    save(userId, () => ({ row: { garage_id: garageId, application_status: 'ACCEPTED' } })),
};
