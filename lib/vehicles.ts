import 'server-only';
import { number, text } from './validate';
import { PhotoModel } from '@/models/photo.model';
import type { VehicleContent } from '@/models/vehicle.model';

export async function readVehicle(id: string, body: Record<string, any>): Promise<VehicleContent> {
  return {
    make: text(body.make, 'Make', { max: 60 }),
    model: text(body.model, 'Model', { max: 60 }),
    year: number(body.year, 'Year', { min: 1900, max: new Date().getFullYear() + 1 }),
    plate: text(body.plate, 'Plate number', { max: 30 }),
    color: text(body.color, 'Color', { max: 30, optional: true }),
    vin: text(body.vin, 'VIN', { max: 30, optional: true }),
    mileage: number(body.mileage, 'Mileage'),
    ...(body.imageUrl !== undefined && { imageUrl: await PhotoModel.storeOne(body.imageUrl, `vehicle:${id}`) }),
  };
}
