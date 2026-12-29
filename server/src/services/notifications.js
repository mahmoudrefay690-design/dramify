import crypto from 'node:crypto';
import { db, now } from '../db.js';

// Notification types a user can switch off. Security and billing notices are always delivered.
const OPTIONAL = new Set(['new_series', 'promotions', 'reward_events', 'spin_reset', 'subscription_reminder']);

export function notify(userId, { type, title, body = '' }) {
  if (OPTIONAL.has(type)) {
    const row = db.prepare('SELECT notification_prefs FROM users WHERE id=?').get(userId);
    const prefs = JSON.parse(row?.notification_prefs || '{}');
    if (prefs[type] === false) return null;
  }
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO notifications (id, user_id, type, title, body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, userId, type, title, body, now());
  return id;
}
