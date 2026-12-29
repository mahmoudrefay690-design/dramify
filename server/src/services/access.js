import { db, now } from '../db.js';
import { HttpError } from '../errors.js';

export const DAY_MS = 24 * 60 * 60 * 1000;

/** Active subscription that covers the series (checked server-side, never trusted from the client). */
export function activeSubscription(userId, at = now()) {
  return db.prepare(`SELECT s.* FROM subscriptions s
    WHERE s.user_id=? AND s.status IN ('active','trialing') AND s.current_period_start<=? AND s.current_period_end>?
    ORDER BY s.current_period_end DESC LIMIT 1`).get(userId, at, at) || null;
}

/** Gold Card entitlements that are currently running. Expiry is by trusted server time. */
export function activeGoldCards(userId, at = now()) {
  return db.prepare(`SELECT * FROM gold_cards WHERE user_id=? AND status='active' AND starts_at<=? AND expires_at>?
    ORDER BY expires_at DESC`).all(userId, at, at);
}

/** Flip expired Gold Cards to 'expired' so the stored status always matches trusted time. */
export function expireGoldCards(at = now()) {
  db.prepare(`UPDATE gold_cards SET status='expired' WHERE status='active' AND expires_at<=?`).run(at);
}

export function getAccess(userId, episode) {
  const at = now();
  const series = db.prepare('SELECT * FROM series WHERE id=?').get(episode.series_id);
  if (episode.access === 'free') return { allowed: true, reason: 'free' };

  const unlocked = db.prepare('SELECT 1 FROM episode_unlocks WHERE user_id=? AND episode_id=?').get(userId, episode.id);
  if (unlocked) return { allowed: true, reason: 'unlocked' };

  if (series?.subscription_included) {
    const sub = activeSubscription(userId, at);
    if (sub) return { allowed: true, reason: 'subscription', expiresAt: sub.current_period_end };
  }
  if (series?.gold_card_eligible) {
    const card = activeGoldCards(userId, at)[0];
    if (card) return { allowed: true, reason: 'gold_card', expiresAt: card.expires_at };
  }
  return {
    allowed: false,
    reason: 'locked',
    dricoinPrice: episode.dricoin_price,
    canUnlockWithDricoin: episode.dricoin_price > 0,
    subscriptionAvailable: !!series?.subscription_included,
    goldCardAvailable: !!series?.gold_card_eligible,
  };
}

export function assertCanWatch(userId, episode) {
  const access = getAccess(userId, episode);
  if (!access.allowed) throw new HttpError(403, 'EPISODE_LOCKED', 'This episode is locked', access);
  return access;
}
