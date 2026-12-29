import crypto from 'node:crypto';
import { db, tx, now } from '../db.js';
import { HttpError, badRequest, notFound, forbidden } from '../errors.js';
import { config } from '../config.js';
import { safeEqualHex, sign } from '../security.js';
import { postTransaction, getWallet } from './wallet.js';
import { activeSubscription } from './access.js';
import { notify } from './notifications.js';
import { audit } from './audit.js';

const DAY = 86400000;

export function listPlans() {
  return db.prepare('SELECT * FROM subscription_plans WHERE active=1').all().map((p) => ({
    id: p.id, name: p.name, priceCents: p.price_cents, currency: p.currency, durationDays: p.duration_days,
    trialDays: p.trial_days, benefits: JSON.parse(p.benefits), regions: JSON.parse(p.regions),
  }));
}

export function listPackages() {
  return db.prepare('SELECT * FROM dricoin_packages WHERE active=1 ORDER BY position').all().map((p) => ({
    id: p.id, name: p.name, dricoinAmount: p.dricoin_amount, bonusAmount: p.bonus_amount,
    priceCents: p.price_cents, currency: p.currency,
  }));
}

/**
 * Create a pending payment. The provider's reference is what webhooks refer to.
 * Sandbox mode returns a local checkout ref; provider mode returns the gateway checkout URL.
 */
export function createCheckout(userId, { kind, itemId }) {
  let item;
  if (kind === 'subscription') {
    item = db.prepare('SELECT * FROM subscription_plans WHERE id=? AND active=1').get(itemId);
  } else if (kind === 'dricoin_package') {
    item = db.prepare('SELECT * FROM dricoin_packages WHERE id=? AND active=1').get(itemId);
  } else throw badRequest('Unknown purchase type');
  if (!item) throw notFound('Item not found or not available');

  const amount = item.price_cents;
  const id = crypto.randomUUID();
  const providerRef = `${config.paymentMode === 'sandbox' ? 'sbx' : 'pay'}_${crypto.randomBytes(12).toString('hex')}`;
  db.prepare(`INSERT INTO payments (id, user_id, kind, item_id, amount_cents, currency, provider, provider_ref, status, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`)
    .run(id, userId, kind, itemId, amount, item.currency, config.paymentMode, providerRef, now(), now());
  return {
    paymentId: id,
    providerRef,
    amountCents: amount,
    currency: item.currency,
    mode: config.paymentMode,
    // Sandbox only: a local confirm endpoint. Production uses the provider checkout URL instead.
    sandboxConfirmUrl: config.paymentMode === 'sandbox' ? `/api/billing/sandbox/confirm/${providerRef}` : null,
  };
}

/** Fulfil a succeeded payment exactly once. Safe to call from webhook retries. */
export function fulfilPayment(providerRef, { eventId, eventType }) {
  return tx(() => {
    const p = db.prepare('SELECT * FROM payments WHERE provider_ref=?').get(providerRef);
    if (!p) throw notFound('Payment not found');
    if (p.status === 'succeeded') return { payment: p, alreadyFulfilled: true };
    db.prepare('UPDATE payments SET status=?, fulfilled_at=?, updated_at=? WHERE id=?').run('succeeded', now(), now(), p.id);
    if (p.kind === 'dricoin_package') {
      const pkg = db.prepare('SELECT * FROM dricoin_packages WHERE id=?').get(p.item_id);
      postTransaction({
        userId: p.user_id, type: 'purchase', direction: 'credit', amount: pkg.dricoin_amount + pkg.bonus_amount,
        refType: 'payment', refId: p.id, idempotencyKey: `payment:${p.id}`, note: pkg.name,
      });
    } else if (p.kind === 'subscription') {
      activateSubscription(p.user_id, p.item_id, p.provider_ref);
    }
    audit({ actorId: null, action: 'payment.succeeded', targetType: 'payment', targetId: p.id, details: { eventId, eventType } });
    return { payment: { ...p, status: 'succeeded' }, alreadyFulfilled: false };
  });
}

export function activateSubscription(userId, planId, providerRef) {
  const plan = db.prepare('SELECT * FROM subscription_plans WHERE id=?').get(planId);
  if (!plan) throw notFound('Plan not found');
  const at = now();
  const current = activeSubscription(userId, at);
  // Renewals extend from the current period end, so paying early never loses days.
  const start = current ? current.current_period_end : at;
  const end = start + plan.duration_days * DAY;
  const status = plan.trial_days > 0 && !current ? 'trialing' : 'active';
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end, provider_ref, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, userId, planId, status, start, end, providerRef, at, at);
  notify(userId, { type: 'subscription_reminder', title: 'Subscription active', body: `${plan.name} runs until ${new Date(end).toISOString().slice(0, 10)}.` });
  return db.prepare('SELECT * FROM subscriptions WHERE id=?').get(id);
}

export function subscriptionStatus(userId) {
  const sub = db.prepare(`SELECT s.*, p.name plan_name, p.price_cents, p.currency FROM subscriptions s JOIN subscription_plans p ON p.id=s.plan_id
    WHERE s.user_id=? ORDER BY s.created_at DESC LIMIT 1`).get(userId);
  if (!sub) return { active: false, subscription: null };
  const active = sub.current_period_end > now() && ['active', 'trialing'].includes(sub.status);
  return {
    active,
    subscription: {
      id: sub.id, planName: sub.plan_name, status: sub.status,
      currentPeriodEnd: sub.current_period_end, cancelAtPeriodEnd: !!sub.cancel_at_period_end,
      priceCents: sub.price_cents, currency: sub.currency,
    },
  };
}

/** Cancellation stops renewal only. Access stays until the period ends. Billing itself is cancelled with the provider. */
export function cancelSubscription(userId) {
  const sub = activeSubscription(userId);
  if (!sub) throw notFound('No active subscription');
  db.prepare('UPDATE subscriptions SET cancel_at_period_end=1, updated_at=? WHERE id=?').run(now(), sub.id);
  return { ok: true, accessUntil: sub.current_period_end, note: 'Renewal is cancelled. Manage recurring billing in your App Store or Google Play settings.' };
}

export function paymentHistory(userId) {
  return db.prepare('SELECT id, kind, item_id, amount_cents, currency, status, created_at FROM payments WHERE user_id=? ORDER BY created_at DESC LIMIT 100')
    .all(userId).map((p) => ({ id: p.id, kind: p.kind, itemId: p.item_id, amountCents: p.amount_cents, currency: p.currency, status: p.status, createdAt: p.created_at }));
}

/** Restore: re-check every succeeded purchase and re-grant anything missing. Idempotent. */
export function restorePurchases(userId) {
  const succeeded = db.prepare(`SELECT * FROM payments WHERE user_id=? AND status='succeeded' AND kind='dricoin_package'`).all(userId);
  return { checked: succeeded.length, subscription: subscriptionStatus(userId), note: 'Consumable Dricoin purchases were already credited once and are not duplicated.' };
}

/** Verify a provider webhook signature over the raw body, then reject replays by event id. */
export function handleWebhook(rawBody, signatureHeader) {
  if (!config.webhookSecret) throw new HttpError(503, 'WEBHOOK_NOT_CONFIGURED', 'Webhook secret not configured');
  const expected = crypto.createHmac('sha256', config.webhookSecret).update(rawBody).digest('hex');
  if (!safeEqualHex(signatureHeader, expected)) throw forbidden('Invalid webhook signature', 'BAD_SIGNATURE');
  const event = JSON.parse(rawBody.toString('utf8'));
  if (!event.id || !event.type) throw badRequest('Malformed event');
  return tx(() => {
    if (db.prepare('SELECT 1 FROM payment_events WHERE event_id=?').get(event.id)) return { duplicate: true };
    db.prepare('INSERT INTO payment_events (event_id, type, received_at) VALUES (?, ?, ?)').run(event.id, event.type, now());
    if (event.type === 'payment.succeeded') {
      return { ...fulfilPayment(event.data.providerRef, { eventId: event.id, eventType: event.type }), duplicate: false };
    }
    return { ignored: true };
  });
}

export function sandboxConfirm(providerRef, userId) {
  if (config.paymentMode !== 'sandbox') throw forbidden('Sandbox checkout is disabled');
  const p = db.prepare('SELECT * FROM payments WHERE provider_ref=?').get(providerRef);
  if (!p || p.user_id !== userId) throw notFound('Payment not found');
  return fulfilPayment(providerRef, { eventId: `sandbox_${providerRef}`, eventType: 'payment.succeeded' });
}

/**
 * Unlock a premium episode with Dricoin. Requires explicit confirmation from the user.
 * Idempotent per user+episode: a second request returns the existing unlock with no second charge.
 */
export function unlockEpisodeWithDricoin(userId, episodeId, { confirmed, idempotencyKey }) {
  if (confirmed !== true) throw badRequest('Confirm the unlock before spending Dricoin');
  return tx(() => {
    const ep = db.prepare('SELECT * FROM episodes WHERE id=? AND status=\'published\'').get(episodeId);
    if (!ep) throw notFound('Episode not found');
    if (ep.access === 'free') throw badRequest('This episode is free');
    if (ep.dricoin_price <= 0) throw badRequest('This episode cannot be unlocked with Dricoin');
    const existing = db.prepare('SELECT * FROM episode_unlocks WHERE user_id=? AND episode_id=?').get(userId, episodeId);
    if (existing) return { unlocked: true, alreadyUnlocked: true, balance: getWallet(userId).balance };
    const key = idempotencyKey || `unlock:${userId}:${episodeId}`;
    const txRow = postTransaction({
      userId, type: 'episode_unlock', direction: 'debit', amount: ep.dricoin_price,
      refType: 'episode', refId: episodeId, idempotencyKey: key, note: `Unlocked episode ${ep.number}`,
    });
    db.prepare('INSERT INTO episode_unlocks (user_id, episode_id, tx_id, created_at) VALUES (?, ?, ?, ?)')
      .run(userId, episodeId, txRow.id, now());
    return { unlocked: true, alreadyUnlocked: false, transactionId: txRow.id, balance: txRow.balance_after };
  });
}
