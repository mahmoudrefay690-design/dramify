import crypto from 'node:crypto';
import { db, tx, now } from '../db.js';
import { HttpError, badRequest, forbidden } from '../errors.js';
import { hashPassword, verifyPassword, randomToken, sha256 } from '../security.js';
import { config } from '../config.js';
import { ensureWallet } from './wallet.js';

const DAY = 86400000;
export const ROLE_PERMISSIONS = {
  super_admin: ['*'],
  content_manager: ['content.*', 'categories.*', 'home.*', 'analytics.read'],
  support_agent: ['support.*', 'users.read', 'users.suspend'],
  finance_manager: ['finance.*', 'subscriptions.*', 'dricoin.*', 'analytics.read', 'users.read'],
  marketing_manager: ['wheel.*', 'home.*', 'notifications.send', 'analytics.read'],
  user: [],
};

export function can(role, permission) {
  const perms = ROLE_PERMISSIONS[role] || [];
  return perms.some((p) => p === '*' || p === permission || (p.endsWith('.*') && permission.startsWith(p.slice(0, -1))));
}

export function validateEmail(email) {
  const e = String(email || '').trim().toLowerCase();
  if (e.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw badRequest('Enter a valid email address');
  return e;
}

export function validatePassword(pw) {
  if (typeof pw !== 'string' || pw.length < 8 || pw.length > 128) throw badRequest('Password must be 8–128 characters');
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) throw badRequest('Password needs at least one letter and one number');
}

export function publicUser(u) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.display_name,
    avatarUrl: u.avatar_url,
    role: u.role,
    emailVerified: !!u.email_verified_at,
    language: u.language,
    notificationPrefs: JSON.parse(u.notification_prefs || '{}'),
    createdAt: u.created_at,
  };
}

export function register({ email, password, displayName }) {
  const e = validateEmail(email);
  validatePassword(password);
  const name = String(displayName || '').trim().slice(0, 40) || e.split('@')[0];
  return tx(() => {
    if (db.prepare('SELECT 1 FROM users WHERE email=?').get(e)) {
      // Same response shape for existing emails would be ideal; we return a generic conflict here.
      throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
    }
    const id = crypto.randomUUID();
    const t = now();
    db.prepare(`INSERT INTO users (id, email, password_hash, display_name, email_verified_at, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)`)
      .run(id, e, hashPassword(password), name, config.requireVerifiedEmail ? null : t, t, t);
    ensureWallet(id);
    if (config.requireVerifiedEmail) issueOneTimeToken(id, 'verify_email', e);
    return db.prepare('SELECT * FROM users WHERE id=?').get(id);
  });
}

export function login({ email, password, userAgent }) {
  const e = String(email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(e);
  // Always run a hash comparison to keep timing similar for unknown emails.
  const ok = verifyPassword(String(password || ''), user?.password_hash || 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA');
  if (!user || !ok) throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  if (user.status !== 'active') throw forbidden('This account is suspended', 'ACCOUNT_SUSPENDED');
  if (config.requireVerifiedEmail && !user.email_verified_at) {
    throw forbidden('Please verify your email first', 'EMAIL_NOT_VERIFIED');
  }
  return createSession(user, userAgent);
}

export function createSession(user, userAgent = null) {
  const token = randomToken();
  const t = now();
  db.prepare(`INSERT INTO sessions (id, user_id, token_hash, user_agent, created_at, expires_at, last_seen_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(crypto.randomUUID(), user.id, sha256(token), userAgent, t, t + config.sessionDays * DAY, t);
  return { token, user: publicUser(user) };
}

export function resolveSession(token) {
  if (!token) return null;
  const row = db.prepare(`SELECT s.id sid, s.expires_at, u.* FROM sessions s JOIN users u ON u.id=s.user_id
                          WHERE s.token_hash=?`).get(sha256(token));
  if (!row || row.expires_at < now()) return null;
  if (row.status !== 'active') return null;
  db.prepare('UPDATE sessions SET last_seen_at=? WHERE id=?').run(now(), row.sid);
  return row;
}

export function logout(token) {
  db.prepare('DELETE FROM sessions WHERE token_hash=?').run(sha256(token));
}

export function logoutAll(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(userId);
}

/** Single-use tokens for email verification and password reset. Only the hash is stored. */
export function issueOneTimeToken(userId, purpose, email) {
  const token = randomToken();
  db.prepare('DELETE FROM one_time_tokens WHERE user_id=? AND purpose=? AND used_at IS NULL').run(userId, purpose);
  db.prepare(`INSERT INTO one_time_tokens (id, user_id, purpose, token_hash, expires_at) VALUES (?, ?, ?, ?, ?)`)
    .run(crypto.randomUUID(), userId, purpose, sha256(token), now() + (purpose === 'verify_email' ? 2 * DAY : 3600000));
  const link = `${purpose === 'verify_email' ? '/verify-email' : '/reset-password'}?token=${token}`;
  // Delivery is an outbox row. Wire a real mail provider in services/mailer.js for production.
  db.prepare('INSERT INTO email_outbox (id, to_address, subject, body, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(crypto.randomUUID(), email, purpose === 'verify_email' ? 'Verify your Dramify email' : 'Reset your Dramify password',
      `Open: ${link}`, now());
  return token;
}

export function consumeOneTimeToken(purpose, token) {
  return tx(() => {
    const row = db.prepare('SELECT * FROM one_time_tokens WHERE token_hash=? AND purpose=?').get(sha256(token || ''), purpose);
    if (!row || row.used_at || row.expires_at < now()) throw badRequest('This link is invalid or has expired');
    db.prepare('UPDATE one_time_tokens SET used_at=? WHERE id=?').run(now(), row.id);
    return row.user_id;
  });
}

export function requestPasswordReset(email) {
  const user = db.prepare('SELECT * FROM users WHERE email=?').get(String(email || '').trim().toLowerCase());
  // Respond the same either way so the endpoint doesn't reveal which emails are registered.
  if (user && user.status === 'active') issueOneTimeToken(user.id, 'reset_password', user.email);
}

export function resetPassword(token, newPassword) {
  validatePassword(newPassword);
  tx(() => {
    const userId = consumeOneTimeToken('reset_password', token);
    db.prepare('UPDATE users SET password_hash=?, updated_at=? WHERE id=?').run(hashPassword(newPassword), now(), userId);
    logoutAll(userId);
  });
}

export function verifyEmail(token) {
  tx(() => {
    const userId = consumeOneTimeToken('verify_email', token);
    db.prepare('UPDATE users SET email_verified_at=?, updated_at=? WHERE id=?').run(now(), now(), userId);
  });
}
