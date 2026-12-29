import crypto from 'node:crypto';
import { db, tx, now } from '../db.js';
import { HttpError } from '../errors.js';
import { postTransaction } from './wallet.js';
import { notify } from './notifications.js';

// Daily login bonus: 10 Dricoin base, +5 per streak day, capped at 50. Admin can change the settings key.
export const DAILY_DEFAULTS = { base: 10, step: 5, cap: 50 };

export function dailyConfig() {
  const row = db.prepare("SELECT value FROM settings WHERE key='daily_bonus'").get();
  return row ? { ...DAILY_DEFAULTS, ...JSON.parse(row.value) } : DAILY_DEFAULTS;
}

const dayOf = (t) => new Date(t).toISOString().slice(0, 10);

export function dailyStatus(userId) {
  const cfg = dailyConfig();
  const today = dayOf(now());
  const last = db.prepare('SELECT * FROM daily_claims WHERE user_id=? ORDER BY day DESC LIMIT 1').get(userId);
  const claimedToday = last?.day === today;
  const yesterday = dayOf(now() - 86400000);
  const streakAlive = last && (last.day === today || last.day === yesterday);
  const nextStreak = claimedToday ? last.streak : streakAlive ? last.streak + 1 : 1;
  return {
    claimedToday,
    streak: claimedToday ? last.streak : streakAlive ? last.streak : 0,
    nextReward: Math.min(cfg.cap, cfg.base + cfg.step * (nextStreak - 1)),
    rules: `Claim once per UTC day. Base ${cfg.base} Dricoin, +${cfg.step} per consecutive day, max ${cfg.cap}.`,
  };
}

export function claimDaily(userId) {
  return tx(() => {
    const status = dailyStatus(userId);
    if (status.claimedToday) throw new HttpError(409, 'ALREADY_CLAIMED', 'Today’s bonus is already claimed');
    const day = dayOf(now());
    const amount = status.nextReward;
    const streak = status.streak + 1;
    db.prepare('INSERT INTO daily_claims (user_id, day, streak, amount, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(userId, day, streak, amount, now());
    const tx_ = postTransaction({
      userId, type: 'daily_bonus', direction: 'credit', amount, refType: 'daily', refId: day,
      idempotencyKey: `daily:${day}`, note: `Daily bonus, day ${streak}`,
    });
    db.prepare('INSERT INTO reward_events (id, user_id, kind, title, amount, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(crypto.randomUUID(), userId, 'daily_login', `Daily login · day ${streak}`, amount, day, now());
    notify(userId, { type: 'reward_events', title: 'Daily bonus claimed', body: `+${amount} Dricoin` });
    return { amount, streak, transaction: tx_ };
  });
}
