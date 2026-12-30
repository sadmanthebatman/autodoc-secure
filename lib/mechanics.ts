import 'server-only';
import { notFound } from './errors';
import { text } from './validate';
import { GarageModel } from '@/models/garage.model';
import { MechanicModel } from '@/models/mechanic.model';
import { PhotoModel } from '@/models/photo.model';
import type { Account } from '@/models/user.model';

export const storeCredential = (user: Account, value: unknown) => PhotoModel.storeOne(value, `credential:${user.id}`);

export async function applyToGarage(user: Account, garageId: string, body: Record<string, any>) {
  if (!(await GarageModel.findById(garageId))) throw notFound('Garage');
  const specialization = text(body.specialization, 'Specialization', { optional: true }) || 'General Diagnostic & Maintenance';
  return MechanicModel.applyToGarage(user.id, garageId, specialization, await storeCredential(user, body.credentialUrl));
}
