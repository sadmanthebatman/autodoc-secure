// End-to-end check of the CSE447 requirements against a running server and its database.
// Use an EMPTY test database, never real data: this script changes rows directly.
//   npm run build && npm start        (terminal 1)
//   npm run test:e2e                  (terminal 2, with the same .env values)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import totp from '../../lib/security/totp.js';

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const PHOTO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

class Browser {
  tab = randomBytes(12).toString('hex');
  agent = 'E2E Browser';
  cookie = '';
  async raw(method, url, body, headers = {}) {
    const response = await fetch(BASE + url, {
      method, body: body && JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', 'X-Tab-Id': this.tab, 'User-Agent': this.agent, Cookie: this.cookie, ...headers },
    });
    const set = response.headers.get('set-cookie');
    if (set) { this.lastSetCookie = set; this.cookie = set.split(';')[0]; }
    return response;
  }
  async call(method, url, body) {
    const response = await this.raw(method, url, body);
    return { status: response.status, ...(await response.json()) };
  }
  async ok(method, url, body) {
    const result = await this.call(method, url, body);
    assert.equal(result.success, true, `${method} ${url}: ${result.status} ${result.error}`);
    return result.data;
  }
  async fails(status, method, url, body) {
    const result = await this.call(method, url, body);
    assert.equal(result.status, status, `${method} ${url} answered ${result.status} (${result.error ?? 'success'}), expected ${status}`);
    return result.error;
  }
  // Each code works once, so a second sign-in uses the next 30-second step, which the server also accepts.
  code(ahead = 0) { return totp.totpAt(this.secret, Math.floor(Date.now() / 30000) + ahead); }
}

async function register(role, name) {
  const browser = new Browser();
  const email = `${role}.${randomBytes(4).toString('hex')}@example.com`;
  const second = await browser.ok('POST', '/api/auth/register', { name, email, phone: '01711112222', role, password: 'password-123' });
  assert.equal(second.step, 'setup');
  assert.match(second.qrCode, /^data:image\/png/);
  browser.secret = second.secret;
  await browser.fails(401, 'GET', '/api/auth/me'); // the password alone opens nothing
  browser.user = await browser.ok('POST', '/api/auth/verify', { code: browser.code() });
  browser.email = email;
  return browser;
}

let customer, stranger, garage, rival, mechanic, admin, request, booking;
test.after(() => db.end());

test('registration, two-step login and roles', async () => {
  customer = await register('customer', 'Rahim Uddin');
  stranger = await register('customer', 'Karim Mia');
  garage = await register('garage', 'Dhaka Motors Owner');
  rival = await register('garage', 'Rival Owner');
  mechanic = await register('mechanic', 'Jamal Mechanic');
  assert.equal(customer.user.name, 'Rahim Uddin');
  assert.equal(customer.user.passwordHash, undefined);
  await new Browser().fails(400, 'POST', '/api/auth/register', { name: 'x', email: 'x@x.com', role: 'admin', password: 'password-123' });
  await new Browser().fails(409, 'POST', '/api/auth/register', { name: 'x', email: customer.email.toUpperCase(), role: 'customer', password: 'password-123' });

  admin = new Browser();
  const second = await admin.ok('POST', '/api/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD });
  assert.equal(second.step, 'setup', 'use an empty database');
  admin.secret = second.secret;
  admin.user = await admin.ok('POST', '/api/auth/verify', { code: admin.code() });
  assert.equal(admin.user.role, 'admin');
});

test('sign-in needs the password and a fresh code', async () => {
  const again = new Browser();
  again.secret = customer.secret;
  await again.fails(401, 'POST', '/api/auth/login', { email: customer.email, password: 'wrong' });
  assert.deepEqual(await again.ok('POST', '/api/auth/login', { email: customer.email, password: 'password-123' }), { step: 'code', account: customer.email });
  const usedCode = again.code();
  const wrong = usedCode === '000000' ? '111111' : '000000';
  await again.fails(401, 'POST', '/api/auth/verify', { code: wrong });
  const before = again.cookie;
  const accepted = again.code(1); // kept, because the clock may move to the next code during this test
  await again.ok('POST', '/api/auth/verify', { code: accepted });
  assert.notEqual(again.cookie, before, 'the session token changes after the second step');
  assert.match(again.lastSetCookie, /HttpOnly/i);
  assert.match(again.lastSetCookie, /SameSite=strict/i);
  const replay = new Browser();
  await replay.ok('POST', '/api/auth/login', { email: customer.email, password: 'password-123' });
  assert.match(await replay.fails(401, 'POST', '/api/auth/verify', { code: accepted }), /already used|Wrong code/);
});

test('an interrupted setup keeps its key, and wrong codes are explained', async () => {
  const browser = new Browser();
  const login = { email: `setup.${randomBytes(4).toString('hex')}@example.com`, password: 'password-123' };
  const first = await browser.ok('POST', '/api/auth/register', { ...login, name: 'Setup Test', role: 'customer' });
  const reloaded = new Browser();
  const second = await reloaded.ok('POST', '/api/auth/login', login);
  assert.equal(second.secret, first.secret, 'the entry added before the reload still works');
  assert.equal(second.entry, first.entry);
  reloaded.secret = totp.generateTotpSecret(); // an entry for some other key
  const tag = first.entry.slice(-4);
  assert.match(await reloaded.fails(401, 'POST', '/api/auth/verify', { code: reloaded.code() }), new RegExp(`ending in ${tag}|clock`));
  reloaded.secret = first.secret;
  assert.match(await reloaded.fails(401, 'POST', '/api/auth/verify', { code: reloaded.code(20) }), /10 minute\(s\) ahead/);
  const code = reloaded.code();
  await reloaded.ok('POST', '/api/auth/verify', { code });
  const later = new Browser();
  await later.ok('POST', '/api/auth/login', login);
  // once two-step login is on, a wrong clock is no longer revealed
  assert.match(await later.fails(401, 'POST', '/api/auth/verify', { code: reloaded.code(20) }), /^Wrong code\. Use the entry for/);
});

test('five wrong passwords lock the account', async () => {
  const target = await register('customer', 'Lock Test');
  const attacker = new Browser();
  for (let i = 0; i < 5; i++) await attacker.fails(401, 'POST', '/api/auth/login', { email: target.email, password: 'guess' });
  await attacker.fails(429, 'POST', '/api/auth/login', { email: target.email, password: 'password-123' });
});

test('sessions cannot be hijacked', async () => {
  const thief = new Browser();
  thief.cookie = customer.cookie;
  await thief.fails(401, 'GET', '/api/auth/me'); // the cookie alone, from another tab id

  const other = await register('customer', 'Session Test');
  const copy = new Browser();
  Object.assign(copy, { tab: other.tab, cookie: other.cookie, agent: 'Another Browser' });
  await copy.fails(401, 'GET', '/api/auth/me');
  await other.fails(401, 'GET', '/api/auth/me'); // the stolen session was revoked

  const leaver = await register('customer', 'Logout Test');
  const oldCookie = leaver.cookie;
  await leaver.ok('POST', '/api/auth/logout');
  leaver.cookie = oldCookie;
  await leaver.fails(401, 'GET', '/api/auth/me');
  const { rows } = await db.query('SELECT token_hash FROM sessions');
  assert.ok(rows.every((row) => !oldCookie.includes(row.token_hash)));
});

test('create, view and edit posts and profiles', async () => {
  const vehicle = await customer.ok('POST', '/api/vehicles', { make: 'Toyota', model: 'Corolla', year: 2019, plate: 'DHA-1234', color: 'Red', vin: 'VIN123', mileage: 42000, imageUrl: PHOTO });
  const input = { vehicleId: vehicle.id, title: 'Brake noise', description: 'গাড়ি থামালে শব্দ হয় (squeals)', category: 'Brakes & Traction', location: 'Gulshan', urgency: 'high', photos: [PHOTO] };
  request = await customer.ok('POST', '/api/requests', input);
  assert.equal(request.description, input.description);
  assert.equal(request.vehicleName, 'Toyota Corolla (2019)');
  const edited = await customer.ok('PUT', `/api/requests/${request.id}`, { ...input, title: 'Loud brake noise', photos: request.photos });
  assert.equal(edited.title, 'Loud brake noise');
  assert.deepEqual(edited.photos, request.photos);

  const image = await customer.raw('GET', request.photos[0]);
  assert.equal(image.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await image.arrayBuffer()).toString('base64'), PHOTO.split(',')[1]);

  const profile = await customer.ok('PUT', '/api/auth/me', { name: 'Rahim Khan', phone: '01799998888', location: 'Banani', avatarUrl: PHOTO });
  assert.equal(profile.name, 'Rahim Khan');
  assert.equal((await customer.ok('GET', '/api/auth/me')).phone, '01799998888');
  await customer.ok('PUT', `/api/vehicles/${vehicle.id}`, { ...vehicle, mileage: 43000, imageUrl: undefined });
  await customer.ok('POST', '/api/vehicles/documents', { vehicleId: vehicle.id, type: 'insurance', name: 'Policy 77', expiryDate: '2030-01-01' });
  const [loaded] = await customer.ok('GET', '/api/vehicles');
  assert.equal(loaded.mileage, 43000);
  assert.match(loaded.imageUrl, /^\/api\/photos\//);
  assert.equal(loaded.documents[0].name, 'Policy 77');
});

test('role-based access control', async () => {
  const nobody = new Browser();
  for (const url of ['/api/auth/me', '/api/requests', '/api/bookings', '/api/vehicles', '/api/garages', '/api/admin/users', '/api/admin/keys', '/api/orders', '/api/products']) {
    await nobody.fails(401, 'GET', url);
  }
  for (const browser of [customer, garage, mechanic]) {
    for (const url of ['/api/admin/users', '/api/admin/keys', '/api/admin/stats', '/api/admin/mechanics', '/api/orders?all=true']) await browser.fails(403, 'GET', url);
    await browser.fails(403, 'POST', '/api/admin/keys', { purpose: 'mac' });
    await browser.fails(403, 'POST', '/api/admin/users/status', { userId: admin.user.id, status: 'suspended', reason: 'x' });
    await browser.fails(403, 'POST', '/api/products', { name: 'x' });
  }
  await stranger.fails(404, 'GET', `/api/requests/${request.id}`);
  await stranger.fails(404, 'PUT', `/api/requests/${request.id}`, { title: 'hacked' });
  await stranger.fails(404, 'GET', request.photos[0].replace(/\?.*/, ''));
  assert.deepEqual(await stranger.ok('GET', '/api/requests'), []);
  await stranger.fails(404, 'GET', `/api/vehicles/${request.vehicleId}`);
  await stranger.fails(404, 'DELETE', `/api/vehicles?id=${request.vehicleId}`);
  await garage.fails(403, 'GET', '/api/vehicles');
  await nobody.fails(401, 'GET', '/api/cron/reminders');
});

test('quote, booking, repair, invoice and review', async () => {
  const quoteInput = { action: 'quote', requestId: request.id, eta: '1 day', notes: 'New pads', warrantyDays: 90 };
  await garage.ok('POST', '/api/requests', { ...quoteInput, price: 120 });
  await garage.fails(409, 'POST', '/api/requests', { ...quoteInput, price: 100 });
  await rival.ok('POST', '/api/requests', { ...quoteInput, price: 150 });
  assert.equal((await rival.ok('GET', `/api/requests/${request.id}`)).quotes.length, 1, 'garages see only their own quote');
  const { quotes } = await customer.ok('GET', `/api/requests/${request.id}`);
  assert.equal(quotes.length, 2);
  const chosen = quotes.find((quote) => quote.price === 120);
  await stranger.fails(404, 'POST', `/api/requests/${request.id}/accept`, { quoteId: chosen.id });
  const results = await Promise.all([1, 2, 3].map(() => customer.call('POST', `/api/requests/${request.id}/accept`, { quoteId: chosen.id })));
  assert.equal(results.filter((result) => result.success).length, 1, 'only one of three simultaneous clicks books');
  booking = results.find((result) => result.success).data;
  await customer.fails(409, 'PUT', `/api/requests/${request.id}`, { title: 'late', description: 'late', category: 'x', location: 'x' });

  const shop = await garage.ok('GET', '/api/garage/profile');
  await mechanic.ok('POST', '/api/mechanics/me', { action: 'upload_credential', credentialUrl: PHOTO });
  await mechanic.ok('POST', '/api/mechanics/me', { action: 'apply_garage', garageId: shop.id, specialization: 'Brakes' });
  const [application] = await garage.ok('GET', '/api/garage-owner/applications');
  assert.equal((await garage.raw('GET', application.credentialUrl)).status, 200);
  assert.equal((await stranger.raw('GET', application.credentialUrl.replace(/\?.*/, ''))).status, 404);
  await rival.fails(403, 'PATCH', `/api/garage-owner/applications/${application.id}/accept`, {});
  await garage.ok('PATCH', `/api/garage-owner/applications/${application.id}/accept`, {});

  const path = `/api/bookings/${booking.id}`;
  await mechanic.fails(404, 'GET', path);
  await garage.ok('PUT', path, { status: 'accepted' });
  await garage.ok('PUT', path, { mechanicName: 'Jamal Mechanic' });
  await mechanic.ok('PUT', path, { status: 'in_progress' });
  await mechanic.ok('PUT', path, { beforePhotos: [PHOTO] });
  const withPhotos = await mechanic.ok('PUT', path, { afterPhotos: [PHOTO, PHOTO] });
  assert.equal((await customer.raw('GET', withPhotos.afterPhotos[1].replace(/tab=.*/, `tab=${customer.tab}`))).status, 200);
  await customer.ok('POST', `${path}/messages`, { text: 'Is it ready?' });
  await mechanic.ok('POST', `${path}/messages`, { text: 'Almost done' });
  const messages = await customer.ok('GET', `${path}/messages`);
  assert.deepEqual(messages.map((m) => [m.senderName, m.text]), [['Rahim Khan', 'Is it ready?'], ['Jamal Mechanic', 'Almost done']]);
  await stranger.fails(404, 'GET', `${path}/messages`);
  await rival.fails(404, 'GET', path);

  await garage.fails(409, 'PUT', path, { status: 'completed' });
  await garage.fails(403, 'PUT', path, { status: 'customer_approved' });
  await customer.ok('PUT', path, { status: 'customer_approved' });
  await garage.ok('PUT', path, { status: 'completed' });
  assert.equal((await customer.ok('GET', `${path}/invoice`)).total, 129.6);
  const invoice = await garage.ok('POST', `${path}/invoice`, { laborCostCents: 10000, parts: [{ name: 'Brake pad', costCents: 5000 }], warrantyMonths: 6 });
  assert.equal(invoice.total, 162);
  const pdf = await customer.raw('GET', invoice.pdfUrl);
  assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0, 5).toString(), '%PDF-');
  await stranger.fails(404, 'GET', `${path}/invoice`);

  await customer.ok('POST', '/api/reviews', { bookingId: booking.id, garageRating: 4, mechanicRating: 5, comment: 'Quiet brakes now' });
  await customer.fails(409, 'POST', '/api/reviews', { bookingId: booking.id, garageRating: 1, comment: 'again' });
  assert.equal((await customer.ok('GET', path)).hasReview, true);
  const claim = await customer.ok('POST', '/api/warranty/claim', { bookingId: booking.id, description: 'Noise is back' });
  assert.equal(claim.booking.price, 0);
  assert.equal((await garage.ok('GET', '/api/garage/analytics')).totalRevenue, 120);
  assert.equal((await admin.ok('GET', '/api/admin/stats')).completedBookings, 1);
});

test('spare parts shop', async () => {
  const product = await admin.ok('POST', '/api/products', { name: 'Oil filter', description: 'Fits most cars', category: 'Filters', priceCents: 900, stockQuantity: 5 });
  await customer.ok('POST', '/api/cart', { productId: product.id, quantity: 2 });
  const [item] = await customer.ok('GET', '/api/cart');
  await stranger.ok('DELETE', `/api/cart/${item.id}`);
  assert.equal((await customer.ok('GET', '/api/cart')).length, 1, 'a stranger cannot empty the cart');
  const { url } = await customer.ok('POST', '/api/checkout/create-session', {});
  const sessionId = new URL(url).searchParams.get('session_id');
  await stranger.fails(404, 'POST', '/api/orders', { sessionId });
  assert.equal((await customer.ok('POST', '/api/orders', { sessionId })).status, 'PAID');
  await customer.ok('POST', '/api/orders', { sessionId });
  assert.equal((await admin.ok('GET', `/api/products/${product.id}`)).stockQuantity, 3, 'stock changes once');
  assert.equal((await admin.ok('GET', '/api/orders?all=true'))[0].userName, 'Rahim Khan');
  await customer.fails(403, 'PUT', '/api/orders', { orderId: 'x', status: 'DELIVERED' });
});

const secretWords = ['Rahim', '01799998888', 'Banani', 'Toyota', 'DHA-1234', 'brake', 'Brake', 'squeals', 'ready?', 'Quiet', 'Policy 77', 'password-123', 'Jamal', 'Dhaka Motors', '@example.com'];
async function dumpDatabase() {
  const { rows: tables } = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
  const parts = await Promise.all(tables.map(async ({ tablename }) => JSON.stringify((await db.query(`SELECT * FROM "${tablename}"`)).rows)));
  return parts.join('\n');
}

test('a stolen database contains no readable personal data', async () => {
  const dump = await dumpDatabase();
  for (const word of [...secretWords, customer.secret, customer.email]) assert.ok(!dump.includes(word), `found "${word}" in the database`);
  const { rows: [user] } = await db.query('SELECT * FROM users WHERE id = $1', [customer.user.id]);
  assert.match(user.email, /^v1\.profile-/);
  assert.match(user.password_hash, /^pbkdf2-sha256\$600000\$/);
  const { rows: [post] } = await db.query('SELECT * FROM service_requests WHERE id = $1', [request.id]);
  assert.match(post.sealed, /^v1\.content-/);
});

test('changes made directly in the database are detected', async () => {
  const id = customer.user.id;
  const { rows: [user] } = await db.query('SELECT * FROM users WHERE id = $1', [id]);
  const attempts = [
    ['users', 'role', 'admin'], ['users', 'status', 'suspended'], ['users', 'password_hash', 'x'],
    ['users', 'phone', user.email], ['users', 'name', user.name.slice(0, -2) + (user.name.endsWith('AA') ? 'BB' : 'AA')],
  ];
  for (const [table, column, value] of attempts) {
    await db.query(`UPDATE ${table} SET ${column} = $2 WHERE id = $1`, [id, value]);
    assert.match(await customer.fails(500, 'GET', '/api/auth/me'), /integrity/, `${column} was changed unnoticed`);
    await db.query(`UPDATE ${table} SET ${column} = $2 WHERE id = $1`, [id, user[column]]);
  }
  await customer.ok('GET', '/api/auth/me');
  await db.query('UPDATE service_requests SET owner_id = $2 WHERE id = $1', [request.id, stranger.user.id]);
  assert.match(await stranger.fails(500, 'GET', '/api/requests'), /integrity/);
  await db.query('UPDATE service_requests SET owner_id = $2 WHERE id = $1', [request.id, id]);
});

test('key rotation re-encrypts everything', async () => {
  const before = (await admin.ok('GET', '/api/admin/keys')).publicKeys.map((key) => key.kid);
  for (const purpose of ['profile', 'content', 'mac']) {
    const result = await admin.ok('POST', '/api/admin/keys', { purpose });
    assert.ok(result.reencrypted > 0);
  }
  assert.equal((await admin.ok('POST', '/api/admin/keys', {})).reencrypted, 0, 'nothing is left on a retired key');
  const after = await admin.ok('GET', '/api/admin/keys');
  assert.ok(after.publicKeys.every((key) => !before.includes(key.kid)));
  assert.doesNotMatch(JSON.stringify(after), /wrapped|secret/i);
  const retired = after.history.filter((key) => key.status === 'retired').map((key) => key.kid);
  const { rows: tables } = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'crypto_keys'`);
  for (const { tablename } of tables) {
    const content = JSON.stringify((await db.query(`SELECT * FROM "${tablename}"`)).rows);
    for (const kid of retired) assert.ok(!content.includes(kid), `${tablename} still uses ${kid}`);
  }
  assert.equal((await customer.ok('GET', '/api/auth/me')).name, 'Rahim Khan');
  assert.equal((await customer.ok('GET', `/api/requests/${request.id}`)).title, 'Loud brake noise');
  assert.equal((await customer.raw('GET', request.photos[0])).status, 200);
});

test('suspending a user ends the session, and lost phones can be replaced', async () => {
  await admin.ok('POST', '/api/admin/users/status', { userId: stranger.user.id, status: 'suspended', reason: 'Fake requests' });
  await stranger.fails(401, 'GET', '/api/auth/me');
  assert.match(await new Browser().fails(403, 'POST', '/api/auth/login', { email: stranger.email, password: 'password-123' }), /Fake requests/);
  await admin.ok('POST', '/api/admin/users/reset-2fa', { userId: rival.user.id });
  await rival.fails(401, 'GET', '/api/auth/me');
  assert.equal((await rival.ok('POST', '/api/auth/login', { email: rival.email, password: 'password-123' })).step, 'setup');
});

test('sample data is encrypted, usable and removed completely', async () => {
  const url = '/api/admin/sample-data';
  for (const method of ['GET', 'POST', 'DELETE']) {
    await customer.fails(403, method, url);
    await new Browser().fails(401, method, url);
  }
  const { rows: tables } = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT IN ('sessions', 'login_attempts')`);
  const counts = async () => Object.fromEntries(await Promise.all(tables.map(async ({ tablename }) =>
    [tablename, (await db.query(`SELECT count(*)::int AS n FROM "${tablename}"`)).rows[0].n])));
  const before = await counts();

  const loaded = await admin.ok('POST', url);
  await admin.fails(409, 'POST', url);
  assert.equal((await admin.ok('GET', url)).users, loaded.accounts.length);
  const { rows: hashes } = await db.query(`SELECT DISTINCT password_hash FROM users WHERE id LIKE 'sample-%'`);
  assert.equal(hashes.length, loaded.accounts.length, 'every password has its own salt');
  const dump = await dumpDatabase();
  for (const word of ['Nusrat', 'Shapla', 'DEMO-GA', 'traffic lights', 'jump start', 'demo.example.com', loaded.password]) {
    assert.ok(!dump.includes(word), `found "${word}" in the database`);
  }

  const signIn = async (email) => {
    const browser = new Browser();
    browser.secret = (await browser.ok('POST', '/api/auth/login', { email, password: loaded.password })).secret;
    await browser.ok('POST', '/api/auth/verify', { code: browser.code() });
    return browser;
  };
  const owner = await signIn('shapla@demo.example.com');
  const jobs = await owner.ok('GET', '/api/bookings');
  assert.deepEqual(jobs.map((job) => job.status).sort(), ['accepted', 'completed', 'completed', 'customer_approved', 'pending']);
  assert.equal((await owner.ok('GET', '/api/garage-owner/applications')).length, 1);
  assert.equal((await owner.ok('GET', '/api/garage/analytics')).averageRating, 5);
  await owner.ok('PUT', `/api/bookings/${jobs.find((job) => job.status === 'pending').id}`, { status: 'accepted' });

  const driver = await signIn('nusrat@demo.example.com');
  const vehicles = await driver.ok('GET', '/api/vehicles');
  assert.equal(vehicles.length, 2);
  assert.equal(vehicles.flatMap((vehicle) => vehicle.reminders).length, 1);
  const done = (await driver.ok('GET', '/api/bookings')).find((job) => job.status === 'completed');
  assert.ok((await driver.ok('GET', `/api/bookings/${done.id}/invoice`)).total > 0);
  // records created while using a sample account must disappear too
  await driver.ok('POST', '/api/requests', { vehicleId: vehicles[0].id, title: 'Live', description: 'Live', category: 'Other', location: 'Dhaka', photos: [PHOTO] });

  await admin.ok('DELETE', url);
  assert.deepEqual(await counts(), before);
  await driver.fails(401, 'GET', '/api/auth/me');
  assert.equal((await customer.ok('GET', `/api/requests/${request.id}`)).title, 'Loud brake noise');
});
