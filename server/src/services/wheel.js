import crypto from 'node:crypto';
import { db, tx, now } from '../db.js';
import { HttpError, badRequest, notFound } from '../errors.js';
import { DAY_MS, activeGoldCards } from './access.js';
import { postTransaction } from './wallet.js';
import { notify } from './notifications.js';
import { audit } from './audit.js';

/** Default campaign: 5 spins per week. Weights are relative; the admin can change them. */
export const DEFAULT_REWARDS = [
  { id: 'gold_card', type: 'gold_card', label: 'Gold Card · 7 days', amount: 0, weight: 5 },
  { id: 'dricoin_50', type: 'dricoin', label: '50 Dricoin', amount: 50, weight: 30 },
  { id: 'dricoin_150', type: 'dricoin', label: '150 Dricoin', amount: 150, weight: 15 },
  { id: 'try_again', type: 'try_again', label: 'Try Again', amount: 0, weight: 35 },
  { id: 'dricoin_20', type: 'dricoin', label: '20 Dricoin', amount: 20, weight: 15 },
];

export function parseRewards(json) {
  try { return JSON.parse(json || '[]'); } catch { return []; }
}

/** Cycle keys define when a user's spin allowance resets. */
export function cycleKey(campaign, at = now()) {
  const d = new Date(at);
  switch (campaign.reset_mode) {
    case 'daily':
      return `day:${d.toISOString().slice(0, 10)}`;
    case 'weekly': {
      // ISO week (Monday start, UTC)
      const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
      const dayNum = date.getUTCDay() || 7;
      date.setUTCDate(date.getUTCDate() + 4 - dayNum);
      const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
      const week = Math.ceil(((date - yearStart) / DAY_MS + 1) / 7);
      return `week:${date.getUTCFullYear()}-W${String(week).padStart(2, '0')}:v${campaign.reset_version}`;
    }
    case 'event':
    case 'manual':
    default:
      return `${campaign.reset_mode}:v${campaign.reset_version}`;
  }
}

export function activeCampaign(at = now()) {
  return db.prepare(`SELECT * FROM wheel_campaigns WHERE status='active'
    AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?)
    ORDER BY created_at DESC LIMIT 1`).get(at, at) || null;
}

/** Weighted pick using a cryptographic RNG. Client never sees or influences this. */
export function pickReward(rewards) {
  const valid = rewards.filter((r) => Number(r.weight) > 0);
  const total = valid.reduce((s, r) => s + Number(r.weight), 0);
  if (!total) throw new HttpError(500, 'WHEEL_MISCONFIGURED', 'Wheel has no rewards with weight');
  let roll = crypto.randomInt(total);
  for (let i = 0; i < valid.length; i += 1) {
    roll -= Number(valid[i].weight);
    if (roll < 0) return { reward: valid[i], slot: rewards.indexOf(valid[i]) };
  }
  return { reward: valid.at(-1), slot: rewards.indexOf(valid.at(-1)) };
}

export function getWheelState(userId) {
  const campaign = activeCampaign();
  if (!campaign) return { active: false, message: 'No active wheel campaign' };
  const key = cycleKey(campaign);
  const allowance = db.prepare('SELECT * FROM wheel_allowances WHERE user_id=? AND campaign_id=? AND cycle_key=?')
    .get(userId, campaign.id, key);
  const max = allowance?.max_spins ?? campaign.max_spins;
  const used = allowance?.used_spins ?? 0;
  const rewards = parseRewards(campaign.rewards);
  const cards = activeGoldCards(userId);
  return {
    active: true,
    campaign: { id: campaign.id, name: campaign.name, resetMode: campaign.reset_mode, goldCardDays: campaign.gold_card_days },
    cycleKey: key,
    maxSpins: max,
    usedSpins: used,
    remainingSpins: Math.max(0, max - used),
    rewards: rewards.map((r, i) => ({ slot: i, label: r.label, type: r.type, amount: r.amount })),
    odds: disclosedOdds(rewards),
    goldCard: cards[0] ? { expiresAt: cards[0].expires_at, startsAt: cards[0].starts_at } : null,
  };
}

function disclosedOdds(rewards) {
  const total = rewards.reduce((s, r) => s + Math.max(0, Number(r.weight) || 0), 0) || 1;
  return rewards.map((r) => ({ label: r.label, percent: Math.round((Math.max(0, r.weight) / total) * 1000) / 10 }));
}

/** Grant a Gold Card. Stacks after any running card so the user gets N consecutive days. */
export function grantGoldCard({ userId, days, source, sourceRef, activation = 'on_issue' }) {
  return tx(() => {
    const at = now();
    const running = db.prepare(`SELECT MAX(expires_at) m FROM gold_cards WHERE user_id=? AND status='active' AND expires_at>?`)
      .get(userId, at).m;
    const id = crypto.randomUUID();
    if (activation === 'on_activate') {
      // Pending until the user taps "Activate": the clock starts only then.
      db.prepare(`INSERT INTO gold_cards (id, user_id, status, source, source_ref, days, starts_at, expires_at, created_at)
                  VALUES (?, ?, 'pending', ?, ?, ?, NULL, NULL, ?)`).run(id, userId, source, sourceRef, days, at);
      notify(userId, { type: 'gold_card_won', title: 'Gold Card won', body: `Activate your ${days}-day Gold Card to start it.` });
      return db.prepare('SELECT * FROM gold_cards WHERE id=?').get(id);
    }
    const startsAt = running && running > at ? running : at;
    const expiresAt = startsAt + days * DAY_MS;
    db.prepare(`INSERT INTO gold_cards (id, user_id, status, source, source_ref, days, starts_at, expires_at, created_at)
                VALUES (?, ?, 'active', ?, ?, ?, ?, ?, ?)`)
      .run(id, userId, source, sourceRef, days, startsAt, expiresAt, at);
    notify(userId, {
      type: 'gold_card_won',
      title: 'Gold Card issued',
      body: `Your ${days}-day Gold Card ${startsAt > at ? 'starts after your current card' : 'is active now'}.`,
    });
    return db.prepare('SELECT * FROM gold_cards WHERE id=?').get(id);
  });
}

/**
 * Perform one spin. All checks and writes happen in a single IMMEDIATE transaction:
 *  1. idempotency replay returns the stored result (no second deduction)
 *  2. conditional UPDATE consumes exactly one spin, and only while used < max
 *  3. outcome is generated server-side and recorded before the response is sent
 */
export function spin({ userId, idempotencyKey, ip }) {
  if (!idempotencyKey || String(idempotencyKey).length < 8 || String(idempotencyKey).length > 100) {
    throw badRequest('A valid idempotency key is required');
  }
  return tx(() => {
    const replay = db.prepare('SELECT * FROM wheel_spins WHERE user_id=? AND idempotency_key=?').get(userId, idempotencyKey);
    if (replay) return { ...formatSpin(replay), replayed: true };

    const campaign = activeCampaign();
    if (!campaign) throw new HttpError(409, 'NO_CAMPAIGN', 'No active wheel campaign');
    const key = cycleKey(campaign);
    const rewards = parseRewards(campaign.rewards);
    if (!rewards.length) throw new HttpError(500, 'WHEEL_MISCONFIGURED', 'Wheel has no rewards');

    db.prepare(`INSERT OR IGNORE INTO wheel_allowances (user_id, campaign_id, cycle_key, max_spins, used_spins)
                VALUES (?, ?, ?, ?, 0)`).run(userId, campaign.id, key, campaign.max_spins);
    const consumed = db.prepare(`UPDATE wheel_allowances SET used_spins=used_spins+1
                WHERE user_id=? AND campaign_id=? AND cycle_key=? AND used_spins < max_spins`)
      .run(userId, campaign.id, key);
    if (consumed.changes !== 1) throw new HttpError(409, 'NO_SPINS_LEFT', 'You have used all spins for this cycle');

    const { reward, slot } = pickReward(rewards);
    const spinId = crypto.randomUUID();
    db.prepare(`INSERT INTO wheel_spins (id, user_id, campaign_id, cycle_key, reward_id, reward_type, reward_label,
                reward_amount, slot_index, idempotency_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(spinId, userId, campaign.id, key, reward.id, reward.type, reward.label, reward.amount || 0, slot, idempotencyKey, now());

    let goldCard = null;
    let wallet = null;
    if (reward.type === 'gold_card') {
      goldCard = grantGoldCard({
        userId, days: campaign.gold_card_days, source: 'wheel', sourceRef: spinId, activation: campaign.gold_card_activation,
      });
    } else if (reward.type === 'dricoin') {
      wallet = postTransaction({
        userId, type: 'spin_reward', direction: 'credit', amount: reward.amount,
        refType: 'wheel_spin', refId: spinId, idempotencyKey: `spin:${spinId}`, note: reward.label,
      });
    }
    db.prepare(`INSERT INTO reward_events (id, user_id, kind, title, amount, ref_id, created_at) VALUES (?, ?, 'wheel_spin', ?, ?, ?, ?)`)
      .run(crypto.randomUUID(), userId, reward.label, reward.amount || 0, spinId, now());
    audit({ actorId: userId, action: 'wheel.spin', targetType: 'wheel_spin', targetId: spinId, details: { reward: reward.id, cycle: key }, ip });

    const row = db.prepare('SELECT * FROM wheel_spins WHERE id=?').get(spinId);
    return { ...formatSpin(row), goldCard: goldCard && { expiresAt: goldCard.expires_at, startsAt: goldCard.starts_at }, wallet };
  });
}

function formatSpin(row) {
  return { id: row.id, slot: row.slot_index, rewardType: row.reward_type, label: row.reward_label, amount: row.reward_amount, createdAt: row.created_at };
}

export function spinHistory(userId, limit = 50) {
  return db.prepare('SELECT * FROM wheel_spins WHERE user_id=? ORDER BY created_at DESC LIMIT ?').all(userId, limit).map(formatSpin);
}

export function assertCampaignExists(id) {
  const c = db.prepare('SELECT * FROM wheel_campaigns WHERE id=?').get(id);
  if (!c) throw notFound('Campaign not found');
  return c;
}

/** Activate a pending Gold Card. Starts after any running card so consecutive days stack. */
export function activatePendingGoldCard(userId, cardId) {
  return tx(() => {
    const at = now();
    const card = db.prepare('SELECT * FROM gold_cards WHERE id=? AND user_id=?').get(cardId, userId);
    if (!card) throw notFound('Gold Card not found');
    if (card.status !== 'pending') throw new HttpError(409, 'NOT_PENDING', 'This Gold Card is not waiting for activation');
    const running = db.prepare(`SELECT MAX(expires_at) m FROM gold_cards WHERE user_id=? AND status='active' AND expires_at>?`)
      .get(userId, at).m;
    const startsAt = running && running > at ? running : at;
    const expiresAt = startsAt + card.days * DAY_MS;
    db.prepare(`UPDATE gold_cards SET status='active', starts_at=?, expires_at=? WHERE id=? AND status='pending'`)
      .run(startsAt, expiresAt, cardId);
    return db.prepare('SELECT * FROM gold_cards WHERE id=?').get(cardId);
  });
}
