import crypto from 'node:crypto';
import { db, tx, now } from '../db.js';
import { HttpError, badRequest } from '../errors.js';

const EARNING_TYPES = new Set(['reward', 'spin_reward', 'daily_bonus', 'task_reward']);

export function ensureWallet(userId) {
  db.prepare('INSERT OR IGNORE INTO dricoin_wallets (user_id, balance, updated_at) VALUES (?, 0, ?)').run(userId, now());
}

export function getWallet(userId) {
  ensureWallet(userId);
  return db.prepare('SELECT * FROM dricoin_wallets WHERE user_id=?').get(userId);
}

/**
 * The single place where Dricoin balances change.
 * - Amounts are positive integers; direction says credit or debit.
 * - idempotencyKey makes a retried request return the original transaction and never double-apply.
 * - A debit that would make the balance negative is rejected.
 */
export function postTransaction({
  userId, type, direction, amount, refType = null, refId = null,
  idempotencyKey = null, note = null, actorId = null,
}) {
  if (!Number.isInteger(amount) || amount <= 0) throw badRequest('Amount must be a positive whole number');
  if (!['credit', 'debit'].includes(direction)) throw badRequest('Invalid direction');

  return tx(() => {
    if (idempotencyKey) {
      const existing = db.prepare('SELECT * FROM dricoin_transactions WHERE user_id=? AND idempotency_key=?')
        .get(userId, idempotencyKey);
      if (existing) return { ...existing, duplicate: true };
    }
    ensureWallet(userId);
    const wallet = db.prepare('SELECT balance FROM dricoin_wallets WHERE user_id=?').get(userId);
    const next = direction === 'credit' ? wallet.balance + amount : wallet.balance - amount;
    if (next < 0) throw new HttpError(402, 'INSUFFICIENT_DRICOIN', 'Not enough Dricoin for this action');

    const earned = direction === 'credit' && EARNING_TYPES.has(type) ? amount : 0;
    const purchased = direction === 'credit' && type === 'purchase' ? amount : 0;
    const spent = direction === 'debit' && type === 'episode_unlock' ? amount : 0;
    db.prepare(`UPDATE dricoin_wallets SET balance=?, earned_total=earned_total+?, purchased_total=purchased_total+?,
                spent_total=spent_total+?, updated_at=? WHERE user_id=?`)
      .run(next, earned, purchased, spent, now(), userId);

    const id = crypto.randomUUID();
    db.prepare(`INSERT INTO dricoin_transactions (id, user_id, type, direction, amount, balance_after, status,
                ref_type, ref_id, idempotency_key, note, actor_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?, ?, ?)`)
      .run(id, userId, type, direction, amount, next, refType, refId, idempotencyKey, note, actorId, now());
    return db.prepare('SELECT * FROM dricoin_transactions WHERE id=?').get(id);
  });
}

export function listTransactions(userId, limit = 50) {
  return db.prepare('SELECT * FROM dricoin_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT ?')
    .all(userId, limit);
}
