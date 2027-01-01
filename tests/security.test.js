'use strict';
// Tests for the CSE447 features built on top of the algorithms.
const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../lib/security');
const { totpAt } = require('../lib/security/totp');

const masterKey = s.generateMasterKey();
async function setup(store = new s.MemoryKeyStore(), key = masterKey) {
  const keys = await new s.KeyManager({ store, masterKey: key }).init();
  return { store, keys, cipher: new s.FieldCipher(keys) };
}

test('passwords are salted, hashed and verified', () => {
  const a = s.hashPassword('correct horse', 1000);
  assert.notEqual(a, s.hashPassword('correct horse', 1000));
  assert.ok(s.verifyPassword('correct horse', a));
  assert.equal(s.verifyPassword('wrong horse', a), false);
});

test('one-time codes cannot be reused and expire', () => {
  const secret = s.generateTotpSecret();
  const now = 1_800_000_000_000;
  const step = now / 30_000;
  const code = totpAt(secret, step);
  assert.equal(s.verifyTotp(secret, code, { now }), step);
  assert.equal(s.verifyTotp(secret, code, { now, lastStep: step }), null);
  assert.equal(s.verifyTotp(secret, code, { now: now + 90_000 }), null);
});

test('a wrong phone clock is recognised during setup', () => {
  const secret = s.generateTotpSecret();
  const now = 1_800_000_000_000;
  for (const minutes of [-90, -2, 3, 360]) {
    assert.equal(s.clockDifference(secret, totpAt(secret, now / 30_000 + minutes * 2), now), minutes);
  }
  assert.equal(s.clockDifference(secret, 'abcdef', now), null);
});

test('profiles use ECC, posts use RSA, and text round-trips', async () => {
  const { cipher } = await setup();
  const post = 'ব্রেক থেকে শব্দ হচ্ছে 🚗 '.repeat(40);
  const email = cipher.encrypt('profile', 'a@b.com', 'users.email:1');
  const request = cipher.encrypt('content', post, 'requests.description:9');
  assert.match(email, /^v1\.profile-/);
  assert.match(request, /^v1\.content-/);
  assert.equal(await cipher.decrypt('profile', email, 'users.email:1'), 'a@b.com');
  assert.equal(await cipher.decrypt('content', request, 'requests.description:9'), post);
});

test('any change to a stored value is detected', async () => {
  const { cipher } = await setup();
  const stored = cipher.encrypt('profile', '01700000000', 'users.phone:1');
  await assert.rejects(cipher.decrypt('profile', stored, 'users.phone:2'), s.IntegrityError); // moved to another row
  const parts = stored.split('.');
  for (const i of [3, 4]) {
    const changed = [...parts];
    changed[i] = (changed[i][0] === 'A' ? 'B' : 'A') + changed[i].slice(1);
    await assert.rejects(cipher.decrypt('profile', changed.join('.'), 'users.phone:1'), s.IntegrityError);
  }
  await assert.rejects(cipher.decrypt('profile', 'plain text', 'users.phone:1'), s.IntegrityError);
});

test('roles and statuses are signed', async () => {
  const { keys, cipher } = await setup();
  const signature = cipher.sign('user-1|customer|active');
  await cipher.verify('user-1|customer|active', signature);
  await assert.rejects(cipher.verify('user-1|admin|active', signature), s.IntegrityError);
  await keys.rotate('mac');
  await cipher.verify('user-1|customer|active', signature);
});

test('email lookup ignores case and hides the address', async () => {
  const { cipher } = await setup();
  assert.equal(cipher.emailIndex(' A@B.com '), cipher.emailIndex('a@b.com'));
  assert.notEqual(cipher.emailIndex('a@b.com'), cipher.emailIndex('a@c.com'));
});

test('a wrong master key or an edited key record is refused', async () => {
  const { store } = await setup();
  await assert.rejects(setup(store, s.generateMasterKey()), /modified, or MASTER_KEY is wrong/);
  store.records[0].publicKey = 'attacker';
  await assert.rejects(setup(store), /modified/);
});

async function rotationScenario(store) {
  const { keys, cipher } = await setup(store);
  const other = await setup(store); // a second server sharing the database
  const before = { profile: cipher.encrypt('profile', 'Rahim', 'c'), content: cipher.encrypt('content', 'Oil leak', 'c') };
  for (const purpose of ['profile', 'content', 'mac']) await keys.rotate(purpose);
  for (const purpose of ['profile', 'content']) {
    const text = await cipher.decrypt(purpose, before[purpose], 'c');
    const refreshed = await cipher.refresh(purpose, before[purpose], 'c');
    assert.notEqual(refreshed.split('.')[1], before[purpose].split('.')[1]);
    assert.equal(await cipher.refresh(purpose, refreshed, 'c'), null);
    assert.equal(await other.cipher.decrypt(purpose, refreshed, 'c'), text);
  }
  const restarted = await setup(store);
  assert.equal(await restarted.cipher.decrypt('profile', before.profile, 'c'), 'Rahim');
  assert.equal(restarted.keys.active('profile').kid, keys.active('profile').kid);
  await assert.rejects(keys.rotate('index'));
  assert.deepEqual(keys.publicKeys().map((k) => k.algorithm), ['ECC', 'RSA']);
}

async function sessionScenario(store) {
  let now = 1_000_000;
  const sessions = new s.SessionManager({ store, now: () => now });
  const pending = await sessions.create(7, 'pending_2fa', 'Chrome');
  assert.equal(await sessions.verify(pending, 'full', 'Chrome'), null); // password alone is not enough
  const token = await sessions.upgrade(pending, 'Chrome');
  assert.equal(await sessions.upgrade(pending, 'Chrome'), null); // the old token is dead
  assert.deepEqual(await sessions.verify(token, 'full', 'Chrome'), { userId: '7' });
  assert.equal(await sessions.verify(token, 'full', 'Firefox'), null); // stolen token
  assert.equal(await sessions.verify(token, 'full', 'Chrome'), null); // and it is now revoked

  const idle = await sessions.create(7, 'full', 'Chrome');
  now += 31 * 60_000;
  assert.equal(await sessions.verify(idle, 'full', 'Chrome'), null);
  const [a, b] = [await sessions.create(7, 'full', 'x'), await sessions.create(8, 'full', 'x')];
  await sessions.revokeAll(7);
  assert.equal(await sessions.verify(a, 'full', 'x'), null);
  assert.deepEqual(await sessions.verify(b, 'full', 'x'), { userId: '8' });
}

test('key rotation (memory)', () => rotationScenario(new s.MemoryKeyStore()));
test('sessions (memory)', () => sessionScenario(new s.MemorySessionStore()));
