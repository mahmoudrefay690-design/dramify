import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fresh, makeUser, makeCampaign } from './helpers.js';

let db, spinMod, walletMod, accessMod, daily;
const onlyGold = [{ id: 'gold', type: 'gold_card', label: 'Gold', amount: 0, weight: 1 }];
const onlyTry = [{ id: 'try', type: 'try_again', label: 'Try', amount: 0, weight: 1 }];
const onlyDricoin = [{ id: 'd', type: 'dricoin', label: '50 DRC', amount: 50, weight: 1 }];

before(async () => {
  ({ db } = await fresh());
  spinMod = await import('../src/services/wheel.js');
  walletMod = await import('../src/services/wallet.js');
  accessMod = await import('../src/services/access.js');
  daily = await import('../src/services/daily.js');
});

test('a user can never spin more than the configured maximum (5)', async () => {
  await fresh();
  makeCampaign(db, { maxSpins: 5, rewards: onlyTry });
  const u = makeUser(db);
  for (let i = 0; i < 5; i++) spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() });
  assert.throws(() => spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() }), (e) => e.code === 'NO_SPINS_LEFT');
  const state = spinMod.getWheelState(u);
  assert.equal(state.usedSpins, 5);
  assert.equal(state.remainingSpins, 0);
});

test('concurrent-style spins with different keys still stop at the cap', async () => {
  await fresh();
  makeCampaign(db, { maxSpins: 3, rewards: onlyTry });
  const u = makeUser(db);
  const results = [];
  for (let i = 0; i < 10; i++) {
    try { results.push(spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() })); } catch (e) { results.push(e); }
  }
  assert.equal(results.filter((r) => r.id).length, 3);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM wheel_spins WHERE user_id=?').get(u).c, 3);
});

test('retrying the same idempotency key does not spend another spin', async () => {
  await fresh();
  makeCampaign(db, { maxSpins: 5, rewards: onlyTry });
  const u = makeUser(db);
  const key = 'same-key-123456';
  const a = spinMod.spin({ userId: u, idempotencyKey: key });
  const b = spinMod.spin({ userId: u, idempotencyKey: key });
  assert.equal(a.id, b.id);
  assert.equal(b.replayed, true);
  assert.equal(spinMod.getWheelState(u).usedSpins, 1);
});

test('spin without a valid idempotency key is rejected', async () => {
  await fresh();
  makeCampaign(db, { rewards: onlyTry });
  const u = makeUser(db);
  assert.throws(() => spinMod.spin({ userId: u, idempotencyKey: 'short' }), (e) => e.status === 400);
});

test('a Dricoin reward credits the wallet exactly once', async () => {
  await fresh();
  makeCampaign(db, { rewards: onlyDricoin });
  const u = makeUser(db);
  spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() });
  assert.equal(walletMod.getWallet(u).balance, 50);
  assert.equal(walletMod.getWallet(u).earned_total, 50);
});

test('a Gold Card reward grants exactly 7 days of trusted time', async () => {
  await fresh();
  makeCampaign(db, { rewards: onlyGold, goldCardDays: 7 });
  const u = makeUser(db);
  const before = Date.now();
  spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() });
  const card = db.prepare("SELECT * FROM gold_cards WHERE user_id=?").get(u);
  assert.equal(card.status, 'active');
  assert.equal(card.days, 7);
  assert.equal(card.expires_at - card.starts_at, 7 * 24 * 60 * 60 * 1000);
  assert.ok(card.starts_at >= before);
});

test('two Gold Cards stack into consecutive days', async () => {
  await fresh();
  makeCampaign(db, { rewards: onlyGold, goldCardDays: 7 });
  const u = makeUser(db);
  spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() });
  spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() });
  const cards = db.prepare('SELECT * FROM gold_cards WHERE user_id=? ORDER BY starts_at').all(u);
  assert.equal(cards.length, 2);
  assert.equal(cards[1].starts_at, cards[0].expires_at, 'second card starts when the first ends');
  assert.equal(cards[1].expires_at - cards[0].starts_at, 14 * 24 * 60 * 60 * 1000);
});

test('"on activate" Gold Card has no clock until the user activates it', async () => {
  await fresh();
  makeCampaign(db, { rewards: onlyGold, goldCardDays: 7, activation: 'on_activate' });
  const u = makeUser(db);
  spinMod.spin({ userId: u, idempotencyKey: crypto.randomUUID() });
  const card = db.prepare('SELECT * FROM gold_cards WHERE user_id=?').get(u);
  assert.equal(card.status, 'pending');
  assert.equal(card.starts_at, null);
  assert.equal(card.expires_at, null);
  spinMod.activatePendingGoldCard(u, card.id);
  const active = db.prepare('SELECT * FROM gold_cards WHERE id=?').get(card.id);
  assert.equal(active.status, 'active');
  assert.equal(active.expires_at - active.starts_at, 7 * 24 * 60 * 60 * 1000);
});

test('an expired Gold Card no longer grants access', async () => {
  await fresh();
  const u = makeUser(db);
  const { seriesId, episodeId } = (await import('./helpers.js')).makeSeries(db, { goldCardEligible: 1 });
  const past = Date.now() - 1000;
  db.prepare(`INSERT INTO gold_cards (id, user_id, status, source, days, starts_at, expires_at, created_at) VALUES (?, ?, 'active', 'test', 7, ?, ?, ?)`)
    .run(crypto.randomUUID(), u, past - 7 * 86400000, past, past);
  const ep = db.prepare('SELECT * FROM episodes WHERE id=?').get(episodeId);
  assert.equal(accessMod.getAccess(u, ep).allowed, false);
});

test('a running Gold Card grants access to covered premium episodes only', async () => {
  await fresh();
  const u = makeUser(db);
  const covered = (await import('./helpers.js')).makeSeries(db, { goldCardEligible: 1, subscriptionIncluded: 0 });
  const notCovered = (await import('./helpers.js')).makeSeries(db, { goldCardEligible: 0, subscriptionIncluded: 0 });
  const now = Date.now();
  db.prepare(`INSERT INTO gold_cards (id, user_id, status, source, days, starts_at, expires_at, created_at) VALUES (?, ?, 'active', 'test', 7, ?, ?, ?)`)
    .run(crypto.randomUUID(), u, now - 1000, now + 86400000, now);
  const epCovered = db.prepare('SELECT * FROM episodes WHERE id=?').get(covered.episodeId);
  const epNot = db.prepare('SELECT * FROM episodes WHERE id=?').get(notCovered.episodeId);
  assert.equal(accessMod.getAccess(u, epCovered).reason, 'gold_card');
  assert.equal(accessMod.getAccess(u, epNot).allowed, false);
});

test('a free episode is always accessible', async () => {
  await fresh();
  const u = makeUser(db);
  const { episodeId } = (await import('./helpers.js')).makeSeries(db, { access: 'free' });
  const ep = db.prepare('SELECT * FROM episodes WHERE id=?').get(episodeId);
  assert.equal(accessMod.getAccess(u, ep).reason, 'free');
});

test('the Dricoin ledger never allows a negative balance', async () => {
  await fresh();
  const u = makeUser(db);
  walletMod.postTransaction({ userId: u, type: 'reward', direction: 'credit', amount: 10 });
  assert.throws(() => walletMod.postTransaction({ userId: u, type: 'episode_unlock', direction: 'debit', amount: 11 }),
    (e) => e.code === 'INSUFFICIENT_DRICOIN');
  assert.equal(walletMod.getWallet(u).balance, 10);
});

test('a ledger idempotency key cannot apply the same change twice', async () => {
  await fresh();
  const u = makeUser(db);
  const a = walletMod.postTransaction({ userId: u, type: 'purchase', direction: 'credit', amount: 100, idempotencyKey: 'pay:1' });
  const b = walletMod.postTransaction({ userId: u, type: 'purchase', direction: 'credit', amount: 100, idempotencyKey: 'pay:1' });
  assert.equal(b.duplicate, true);
  assert.equal(a.id, b.id);
  assert.equal(walletMod.getWallet(u).balance, 100);
});

test('the ledger rejects zero or fractional amounts', async () => {
  await fresh();
  const u = makeUser(db);
  assert.throws(() => walletMod.postTransaction({ userId: u, type: 'reward', direction: 'credit', amount: 0 }));
  assert.throws(() => walletMod.postTransaction({ userId: u, type: 'reward', direction: 'credit', amount: 1.5 }));
});

test('daily bonus can be claimed once per day and streak grows', async () => {
  await fresh();
  const u = makeUser(db);
  const first = daily.claimDaily(u);
  assert.equal(first.streak, 1);
  assert.equal(first.amount, 10);
  assert.throws(() => daily.claimDaily(u), (e) => e.code === 'ALREADY_CLAIMED');
  assert.equal(walletMod.getWallet(u).balance, 10);
});

test('the weekly cycle key changes at a week boundary', async () => {
  const c = { reset_mode: 'weekly', reset_version: 1 };
  const monday = Date.UTC(2026, 0, 5, 12);      // a Monday
  const sunday = Date.UTC(2026, 0, 11, 12);     // same ISO week
  const nextMonday = Date.UTC(2026, 0, 12, 12);
  assert.equal(spinMod.cycleKey(c, monday), spinMod.cycleKey(c, sunday));
  assert.notEqual(spinMod.cycleKey(c, sunday), spinMod.cycleKey(c, nextMonday));
});
