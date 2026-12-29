import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fresh, makeUser, makeSeries } from './helpers.js';

let db, billing, auth, content, media, sec;
before(async () => {
  ({ db } = await fresh());
  billing = await import('../src/services/billing.js');
  auth = await import('../src/services/auth.js');
  content = await import('../src/services/content.js');
  media = await import('../src/services/media.js');
  sec = await import('../src/security.js');
});

test('unlocking with Dricoin requires explicit confirmation', async () => {
  await fresh();
  const u = makeUser(db);
  const { episodeId } = makeSeries(db, { price: 20 });
  db.prepare("UPDATE dricoin_wallets SET balance=100 WHERE user_id=?").run(u);
  assert.throws(() => billing.unlockEpisodeWithDricoin(u, episodeId, { confirmed: false }), (e) => e.status === 400);
  assert.throws(() => billing.unlockEpisodeWithDricoin(u, episodeId, {}), (e) => e.status === 400);
  assert.equal(db.prepare('SELECT balance FROM dricoin_wallets WHERE user_id=?').get(u).balance, 100);
});

test('an episode unlock charges once even when repeated', async () => {
  await fresh();
  const u = makeUser(db);
  const { episodeId } = makeSeries(db, { price: 20 });
  db.prepare("UPDATE dricoin_wallets SET balance=100 WHERE user_id=?").run(u);
  billing.unlockEpisodeWithDricoin(u, episodeId, { confirmed: true });
  const again = billing.unlockEpisodeWithDricoin(u, episodeId, { confirmed: true });
  assert.equal(again.alreadyUnlocked, true);
  assert.equal(db.prepare('SELECT balance FROM dricoin_wallets WHERE user_id=?').get(u).balance, 80);
});

test('unlocked episode is accessible afterwards', async () => {
  await fresh();
  const u = makeUser(db);
  const { episodeId } = makeSeries(db, { price: 20 });
  db.prepare("UPDATE dricoin_wallets SET balance=100 WHERE user_id=?").run(u);
  billing.unlockEpisodeWithDricoin(u, episodeId, { confirmed: true });
  const ep = db.prepare('SELECT * FROM episodes WHERE id=?').get(episodeId);
  const { getAccess } = await import('../src/services/access.js');
  assert.equal(getAccess(u, ep).reason, 'unlocked');
});

test('a webhook with a bad signature is rejected', async () => {
  const { config } = await import('../src/config.js');
  config.webhookSecret = 'whsec_test';
  const body = Buffer.from(JSON.stringify({ id: 'evt_1', type: 'payment.succeeded', data: { providerRef: 'x' } }));
  assert.throws(() => billing.handleWebhook(body, 'deadbeef'), (e) => e.code === 'BAD_SIGNATURE');
});

test('a valid webhook is processed once, replays are ignored', async () => {
  await fresh();
  const { config } = await import('../src/config.js');
  config.webhookSecret = 'whsec_test';
  const u = makeUser(db);
  db.prepare(`INSERT INTO dricoin_packages (id, name, dricoin_amount, bonus_amount, price_cents, currency, active, position)
              VALUES ('pk', 'P', 100, 0, 199, 'USD', 1, 1)`).run();
  const ref = 'pay_test_1';
  db.prepare(`INSERT INTO payments (id, user_id, kind, item_id, amount_cents, currency, provider, provider_ref, status, created_at, updated_at)
              VALUES ('p1', ?, 'dricoin_package', 'pk', 199, 'USD', 'provider', ?, 'pending', ?, ?)`).run(u, ref, Date.now(), Date.now());
  const body = Buffer.from(JSON.stringify({ id: 'evt_42', type: 'payment.succeeded', data: { providerRef: ref } }));
  const sig = crypto.createHmac('sha256', 'whsec_test').update(body).digest('hex');
  const first = billing.handleWebhook(body, sig);
  const replay = billing.handleWebhook(body, sig);
  assert.equal(first.duplicate, false);
  assert.equal(replay.duplicate, true);
  assert.equal(db.prepare('SELECT balance FROM dricoin_wallets WHERE user_id=?').get(u).balance, 100);
});

test('media links are signed and expire', async () => {
  const { signMediaUrl, verifyMediaRequest } = media;
  const { url } = signMediaUrl('videos/a.mp4');
  const q = new URL(url, 'http://x').searchParams;
  assert.equal(verifyMediaRequest('videos/a.mp4', q.get('exp'), q.get('sig')), true);
  assert.equal(verifyMediaRequest('videos/b.mp4', q.get('exp'), q.get('sig')), false, 'signature is bound to the file');
  const past = Math.floor(Date.now() / 1000) - 10;
  const bad = sec.sign(`videos/a.mp4|${past}`, 'media');
  assert.equal(verifyMediaRequest('videos/a.mp4', past, bad), false, 'expired link rejected');
});

test('media path traversal is blocked', () => {
  assert.equal(media.resolveMediaPath('../../etc/passwd'), null);
});

test('passwords are hashed and verified, never stored in plain text', () => {
  const h = sec.hashPassword('Secret123');
  assert.ok(h.startsWith('scrypt$'));
  assert.ok(!h.includes('Secret123'));
  assert.equal(sec.verifyPassword('Secret123', h), true);
  assert.equal(sec.verifyPassword('wrong', h), false);
});

test('password policy enforces length and a letter and a number', () => {
  assert.throws(() => auth.validatePassword('short1'));
  assert.throws(() => auth.validatePassword('allletters'));
  assert.throws(() => auth.validatePassword('12345678'));
  assert.doesNotThrow(() => auth.validatePassword('Good1pass'));
});

test('roles only grant the permissions they should', () => {
  assert.equal(auth.can('support_agent', 'support.write'), true);
  assert.equal(auth.can('support_agent', 'dricoin.write'), false);
  assert.equal(auth.can('finance_manager', 'dricoin.write'), true);
  assert.equal(auth.can('content_manager', 'wheel.write'), false);
  assert.equal(auth.can('user', 'content.read'), false);
  assert.equal(auth.can('super_admin', 'anything.at.all'), true);
});

test('watch progress is clamped and cannot be saved for a locked episode', async () => {
  await fresh();
  const u = makeUser(db);
  const { episodeId } = makeSeries(db, { access: 'premium', price: 20 });
  assert.throws(() => content.saveProgress(u, episodeId, { positionSec: 10, durationSec: 60 }), (e) => e.code === 'EPISODE_LOCKED');
});

test('progress is clamped to episode duration on free episodes', async () => {
  await fresh();
  const u = makeUser(db);
  const { episodeId } = makeSeries(db, { access: 'free' });
  const r = content.saveProgress(u, episodeId, { positionSec: 9999, durationSec: 60 });
  assert.equal(r.positionSec, 60);
  assert.equal(r.completed, true);
});

test('a rate limiter blocks requests over the limit', async () => {
  const { rateLimit } = sec;
  const limiter = rateLimit({ name: 't', windowMs: 60000, max: 2 });
  const req = { ip: '1.2.3.4', user: null };
  let blocked = null;
  for (let i = 0; i < 3; i++) limiter(req, {}, (err) => { if (err) blocked = err; });
  assert.equal(blocked?.status, 429);
});
