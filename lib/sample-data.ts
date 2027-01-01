import 'server-only';
import { query, sql } from './db';
import { insert } from './db/sealed';
import { HttpError } from './errors';
import { newId } from './ids';
import { hashPassword } from './security';
import { randomBytes } from './security/crypto/bytes';
import { security } from './security/server';
import type { BookingStatus, Role } from './types';
import { BookingModel } from '@/models/booking.model';
import { GarageModel } from '@/models/garage.model';
import { InvoiceModel } from '@/models/invoice.model';
import { UserModel, type Account } from '@/models/user.model';

// Invented records for demos. Everything goes through the same encryption as real data.
// Every id starts with "sample-", which is how the records are found again when they are removed.
const sampleId = (kind: string) => newId(`sample-${kind}`);
const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);
const dateIn = (days: number) => daysAgo(-days).toISOString().split('T')[0];

const PEOPLE = {
  nusrat: ['customer', 'Nusrat Demo', 150], tanvir: ['customer', 'Tanvir Demo', 120], farhana: ['customer', 'Farhana Demo', 95],
  imran: ['customer', 'Imran Demo', 60], sumaiya: ['customer', 'Sumaiya Demo', 20],
  shapla: ['garage', 'Kamal Demo', 145], padma: ['garage', 'Rafiq Demo', 130], jamuna: ['garage', 'Selina Demo', 70],
  arif: ['mechanic', 'Arif Demo', 125], babul: ['mechanic', 'Babul Demo', 90], jewel: ['mechanic', 'Jewel Demo', 10],
} satisfies Record<string, [Role, string, number]>;
type Person = keyof typeof PEOPLE;

const GARAGES = [
  { owner: 'shapla', name: 'Shapla Auto Care (Demo)', address: 'Road 11, Banani, Dhaka', specialties: ['Brakes & Traction', 'Oil & Fluids'] },
  { owner: 'padma', name: 'Padma Motor Works (Demo)', address: 'Section 10, Mirpur, Dhaka', specialties: ['Engine & Diagnostics', 'Electrical & Battery'] },
  { owner: 'jamuna', name: 'Jamuna Car Clinic (Demo)', address: 'Sector 7, Uttara, Dhaka', specialties: ['Heating & AC', 'Suspension & Steering'] },
] as const;

const MECHANICS = [
  { person: 'arif', garage: 'shapla', status: 'ACCEPTED', specialization: 'Brakes' },
  { person: 'babul', garage: 'padma', status: 'ACCEPTED', specialization: 'Engines' },
  { person: 'jewel', garage: 'shapla', status: 'PENDING', specialization: 'Electrical systems' },
] as const;

// owner, make, model, year, plate, color, mileage, days until the insurance expires
const VEHICLES: [Person, string, string, number, string, string, number, number][] = [
  ['nusrat', 'Toyota', 'Corolla', 2018, 'DEMO-GA-1101', 'White', 54000, 12],
  ['nusrat', 'Honda', 'Vezel', 2020, 'DEMO-GHA-1102', 'Blue', 31000, 200],
  ['tanvir', 'BMW', '320i', 2021, 'DEMO-GA-1103', 'Black', 28000, 25],
  ['farhana', 'Nissan', 'X-Trail', 2017, 'DEMO-GHA-1104', 'Silver', 72000, 150],
  ['imran', 'Toyota', 'Axio', 2016, 'DEMO-GA-1105', 'Red', 88000, 300],
  ['sumaiya', 'Honda', 'Civic', 2019, 'DEMO-GA-1106', 'Grey', 40500, 90],
];

interface Job {
  vehicle: number;
  days: number;
  title: string;
  category: string;
  description: string;
  urgency: 'low' | 'medium' | 'high';
  quotes: [garage: Person, price: number][];
  /** The first quote was accepted, and the job got this far. */
  booked?: BookingStatus;
  review?: [stars: number, comment: string];
}

const JOBS: Job[] = [
  { vehicle: 0, days: 118, title: 'Brake pads worn out', category: 'Brakes & Traction', urgency: 'high', description: 'The front brakes grind when I stop at traffic lights.', quotes: [['shapla', 95], ['padma', 120]], booked: 'completed', review: [5, 'Quick work and a clear price. The brakes are quiet again.'] },
  { vehicle: 2, days: 88, title: 'Check engine light is on', category: 'Engine & Diagnostics', urgency: 'high', description: 'The light came on yesterday and the car shakes at idle.', quotes: [['padma', 210], ['jamuna', 240]], booked: 'completed', review: [4, 'Good diagnosis. It took one day longer than planned.'] },
  { vehicle: 3, days: 55, title: 'AC blows warm air', category: 'Heating & AC', urgency: 'medium', description: 'The AC cools for five minutes and then the air turns warm.', quotes: [['jamuna', 140]], booked: 'completed', review: [5, 'The AC works perfectly now.'] },
  { vehicle: 1, days: 27, title: 'Full oil and filter change', category: 'Oil & Fluids', urgency: 'low', description: 'Regular service. The last oil change was 8,000 km ago.', quotes: [['shapla', 60], ['jamuna', 75]], booked: 'completed' },
  { vehicle: 4, days: 6, title: 'Knocking noise from the front wheel', category: 'Suspension & Steering', urgency: 'high', description: 'There is a knock on the left side when I drive over bumps.', quotes: [['shapla', 180], ['jamuna', 165]], booked: 'customer_approved' },
  { vehicle: 2, days: 4, title: 'Battery dies overnight', category: 'Electrical & Battery', urgency: 'high', description: 'The car needs a jump start every morning.', quotes: [['padma', 110]], booked: 'in_progress' },
  { vehicle: 5, days: 3, title: 'Steering wheel shakes at speed', category: 'Suspension & Steering', urgency: 'medium', description: 'The wheel vibrates above 80 km/h.', quotes: [['shapla', 85]], booked: 'accepted' },
  { vehicle: 3, days: 2, title: 'Brake fluid leak', category: 'Brakes & Traction', urgency: 'high', description: 'I found a small puddle near the rear wheel.', quotes: [['shapla', 130], ['padma', 150]], booked: 'pending' },
  { vehicle: 0, days: 2, title: 'Slow engine start in the morning', category: 'Engine & Diagnostics', urgency: 'medium', description: 'It takes three or four tries to start the engine.', quotes: [['padma', 90], ['shapla', 105], ['jamuna', 99]] },
  { vehicle: 4, days: 1, title: 'AC makes a rattling noise', category: 'Heating & AC', urgency: 'low', description: 'There is a rattle behind the dashboard when the fan is on.', quotes: [['jamuna', 70]] },
  { vehicle: 5, days: 1, title: 'New tires needed', category: 'Tires & Wheels', urgency: 'medium', description: 'All four tires are nearly worn out. Please quote with balancing.', quotes: [] },
  { vehicle: 1, days: 0, title: 'Rear light not working', category: 'Electrical & Battery', urgency: 'medium', description: 'The left rear light went out last night.', quotes: [] },
];

// name, category, price in cents, stock, description
const PRODUCTS: [string, string, number, number, string][] = [
  ['Ceramic Brake Pads (Demo)', 'Brakes', 4500, 25, 'Front axle set for most Japanese sedans.'],
  ['Oil Filter (Demo)', 'Engine Parts', 900, 80, 'Standard spin-on oil filter.'],
  ['Synthetic Engine Oil 5W-30, 4 L (Demo)', 'Fluids & Chemicals', 3200, 40, 'Fully synthetic oil for petrol engines.'],
  ['12V Car Battery, 60 Ah (Demo)', 'Electrical & Ignition', 8900, 12, 'Maintenance-free battery.'],
  ['LED Headlight Bulbs, pair (Demo)', 'Electrical & Ignition', 2700, 30, 'Bright white H4 bulbs.'],
  ['Front Shock Absorber (Demo)', 'Suspension & Steering', 6400, 10, 'Gas-filled shock absorber.'],
];

const STAGES: BookingStatus[] = ['accepted', 'in_progress', 'customer_approved', 'completed'];

export async function countSampleUsers(): Promise<number> {
  await security();
  const [row] = await sql`SELECT count(*)::int AS total FROM users WHERE id LIKE 'sample-%'`;
  return row.total;
}

/** Adds the sample records. The password is random, so nobody can read it in the public source code. */
export async function loadSampleData() {
  if (await countSampleUsers()) throw new HttpError(409, 'Sample data is already loaded. Remove it before loading it again.');
  const password = `demo-${randomBytes(6).toString('hex')}`;

  const accounts = {} as Record<Person, Account>;
  for (const [i, key] of (Object.keys(PEOPLE) as Person[]).entries()) {
    const [role, name, days] = PEOPLE[key];
    const user = await UserModel.create(
      { name, email: `${key}@demo.example.com`, phone: `0170000${String(1001 + i)}`, role, passwordHash: hashPassword(password) },
      sampleId('user'),
      daysAgo(days)
    );
    if (!user) throw new HttpError(409, `The email ${key}@demo.example.com is already in use`);
    accounts[key] = user;
  }

  const garageIds = {} as Record<Person, string>;
  for (const { owner, name, address, specialties } of GARAGES) {
    const { id, phone, email } = accounts[owner];
    const garage = await insert('garages', { owner_id: id }, { name, address, phone, email, specialties }, sampleId('gar'), daysAgo(PEOPLE[owner][2]));
    garageIds[owner] = garage!.id;
  }
  const garageName = (owner: Person) => GARAGES.find((garage) => garage.owner === owner)!.name;

  for (const { person, garage, status, specialization } of MECHANICS) {
    await insert('mechanics', { user_id: accounts[person].id, garage_id: garageIds[garage], application_status: status }, { specialization }, sampleId('mech'));
  }

  const vehicleIds: string[] = [];
  for (const [owner, make, model, year, plate, color, mileage, insuranceDays] of VEHICLES) {
    const id = sampleId('veh');
    vehicleIds.push(id);
    await insert('vehicles', { owner_id: accounts[owner].id }, { make, model, year, plate, color, vin: '', mileage }, id, daysAgo(PEOPLE[owner][2]));
    await insert('vehicle_documents', { vehicle_id: id }, { type: 'insurance', name: 'Insurance policy', expiryDate: dateIn(insuranceDays) }, sampleId('doc'));
  }

  for (const job of JOBS) await addJob(job, accounts, garageIds, garageName, vehicleIds[job.vehicle]);

  for (const [name, category, price, stock, description] of PRODUCTS) {
    await sql`INSERT INTO products (id, name, description, price_cents, category, stock_quantity)
      VALUES (${sampleId('prod')}, ${name}, ${description}, ${price}, ${category}, ${stock})`;
  }

  return {
    password,
    accounts: Object.values(accounts).map(({ name, email, role }) => ({ name, email, role })),
    vehicles: VEHICLES.length, requests: JOBS.length, bookings: JOBS.filter((job) => job.booked).length, products: PRODUCTS.length,
  };
}

async function addJob(
  job: Job, accounts: Record<Person, Account>, garageIds: Record<Person, string>, garageName: (owner: Person) => string, vehicleId: string
) {
  const [owner, make, model, year] = VEHICLES[job.vehicle];
  const customer = accounts[owner];
  const vehicleName = `${make} ${model} (${year})`;
  const created = daysAgo(job.days);
  const requestId = sampleId('req');

  const quoteIds: string[] = [];
  for (const [garage, price] of job.quotes) {
    const id = sampleId('quote');
    quoteIds.push(id);
    await insert('quotes', { request_id: requestId, garage_id: garageIds[garage] },
      { garageName: garageName(garage), price, eta: '1-2 days', notes: 'Parts and labor included.', warrantyDays: 90 }, id, created);
  }
  await insert(
    'service_requests',
    {
      owner_id: customer.id, vehicle_id: vehicleId, accepted_quote_id: job.booked ? quoteIds[0] : null,
      status: job.booked ? 'booked' : job.quotes.length ? 'quoted' : 'open',
    },
    {
      title: job.title, description: job.description, category: job.category, location: 'Gulshan, Dhaka', urgency: job.urgency, photos: [],
      vehicleName, ownerName: customer.name,
    },
    requestId, created
  );
  if (!job.booked) return;

  const [garage, price] = job.quotes[0];
  const staff = MECHANICS.find((mechanic) => mechanic.garage === garage && mechanic.status === 'ACCEPTED');
  const mechanic = staff && job.booked !== 'pending' && job.booked !== 'accepted' ? accounts[staff.person] : undefined;
  const reached = STAGES.slice(0, STAGES.indexOf(job.booked) + 1);
  const record = await insert(
    'service_bookings',
    {
      request_id: requestId, vehicle_id: vehicleId, customer_id: customer.id, garage_id: garageIds[garage],
      mechanic_id: mechanic?.id ?? null, status: job.booked,
    },
    {
      vehicleName, customerName: customer.name, customerPhone: customer.phone, garageName: garageName(garage), mechanicName: mechanic?.name,
      serviceTitle: job.title, serviceType: job.category, serviceDescription: job.description, price, warrantyDays: 90,
      scheduledDate: created.toISOString().split('T')[0], beforePhotos: [], afterPhotos: [],
      times: Object.fromEntries(reached.map((stage, i) => [stage, new Date(created.getTime() + (i + 1) * 5 * 60 * 60 * 1000).toISOString()])),
    },
    sampleId('book'), created
  );

  if (mechanic) {
    const lines: [Account, string][] = [[customer, 'Hello, when will my car be ready?'], [mechanic, 'We are working on it. It should be ready tomorrow.']];
    for (const [i, [sender, text]] of lines.entries()) {
      await insert('booking_messages', { booking_id: record!.id, sender_id: sender.id },
        { senderName: sender.name, senderRole: sender.role, text }, sampleId('msg'), new Date(created.getTime() + (i + 1) * 60 * 60 * 1000));
    }
  }
  if (job.booked !== 'completed') return;

  const booking = (await BookingModel.findById(record!.id))!;
  await InvoiceModel.issue(booking, await GarageModel.findById(garageIds[garage]), { laborCostCents: price * 100, parts: [], warrantyMonths: 3 }, created);
  if (job.review) {
    const [garageRating, comment] = job.review;
    await insert('reviews', { booking_id: booking.id, garage_id: booking.garageId },
      { garageName: booking.garageName, customerName: customer.name, garageRating, mechanicRating: garageRating, comment }, sampleId('rev'), created);
  }
}

/** Deletes the sample accounts and everything they created. Records of real users are not touched. */
export async function removeSampleData() {
  await security();
  const bookings = `(SELECT id FROM service_bookings WHERE customer_id LIKE 'sample-%')`;
  const requests = `(SELECT id FROM service_requests WHERE owner_id LIKE 'sample-%')`;
  const vehicles = `(SELECT id FROM vehicles WHERE owner_id LIKE 'sample-%')`;
  const orders = `(SELECT id FROM orders WHERE user_id LIKE 'sample-%')`;
  // Fixed text only: nothing here comes from a request.
  for (const [table, condition] of [
    ['photos', `scope LIKE '%:sample-%' OR split_part(scope, ':', 2) IN (SELECT id FROM service_bookings WHERE customer_id LIKE 'sample-%'
      UNION SELECT id FROM service_requests WHERE owner_id LIKE 'sample-%' UNION SELECT id FROM vehicles WHERE owner_id LIKE 'sample-%')`],
    ['reviews', `booking_id IN ${bookings}`],
    ['invoices', `booking_id IN ${bookings}`],
    ['booking_messages', `booking_id IN ${bookings}`],
    ['service_bookings', `customer_id LIKE 'sample-%'`],
    ['quotes', `request_id IN ${requests} OR garage_id LIKE 'sample-%'`],
    ['service_requests', `owner_id LIKE 'sample-%'`],
    ['vehicle_documents', `vehicle_id IN ${vehicles}`],
    ['vehicles', `owner_id LIKE 'sample-%'`],
    ['mechanics', `user_id LIKE 'sample-%'`],
    ['garages', `owner_id LIKE 'sample-%'`],
    ['order_items', `order_id IN ${orders}`],
    ['orders', `user_id LIKE 'sample-%'`],
    ['cart_items', `user_id LIKE 'sample-%' OR product_id LIKE 'sample-%'`],
    ['products', `id LIKE 'sample-%' AND id NOT IN (SELECT product_id FROM order_items)`],
    ['sessions', `user_id LIKE 'sample-%'`],
    ['users', `id LIKE 'sample-%'`],
  ]) await query(`DELETE FROM ${table} WHERE ${condition}`);
}
