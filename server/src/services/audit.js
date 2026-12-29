import crypto from 'node:crypto';
import { db, now } from '../db.js';

/** Append-only audit trail for every admin action and every sensitive server-side change. */
export function audit({ actorId = null, action, targetType = null, targetId = null, details = {}, ip = null }) {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, details, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(crypto.randomUUID(), actorId, action, targetType, targetId, JSON.stringify(details), ip, now());
}
