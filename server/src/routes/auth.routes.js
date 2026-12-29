import { Router } from 'express';
import * as auth from '../services/auth.js';
import { bearer, requireUser, asyncHandler } from '../middleware.js';
import { rateLimit, hashPassword, verifyPassword, sha256 } from '../security.js';
import { db, now } from '../db.js';
import { badRequest, HttpError } from '../errors.js';
import { audit } from '../services/audit.js';
import { config } from '../config.js';
import { signInWithGoogle } from '../services/google-auth.js';

const r = Router();
const loginLimit = rateLimit({ name: 'login', windowMs: 15 * 60_000, max: 20 });
const resetLimit = rateLimit({ name: 'reset', windowMs: 60 * 60_000, max: 5 });
const pwLimit = rateLimit({ name: 'pw', windowMs: 60 * 60_000, max: 10 });

r.post('/register', rateLimit({ name: 'register', windowMs: 60 * 60_000, max: 10 }), asyncHandler((req, res) => {
  const user = auth.register(req.body || {});
  if (config.requireVerifiedEmail) {
    return res.status(201).json({ verificationRequired: true, message: 'Check your email to verify your account.' });
  }
  const session = auth.createSession(user, req.get('user-agent'));
  res.status(201).json(session);
}));

r.post('/login', loginLimit, asyncHandler((req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) throw badRequest('Email and password are required');
  res.json(auth.login({ email, password, userAgent: req.get('user-agent') }));
}));

r.post('/google', loginLimit, asyncHandler(async (req, res) => {
  const { credential } = req.body || {};
  if (!credential) throw badRequest('Google credential is required');
  res.json(await signInWithGoogle({ credential, userAgent: req.get('user-agent'), ip: req.ip }));
}));

r.post('/logout', asyncHandler((req, res) => {
  const t = bearer(req);
  if (t) auth.logout(t);
  res.json({ ok: true });
}));

r.get('/me', requireUser, asyncHandler((req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  res.json({ user: auth.publicUser(u) });
}));

r.post('/verify-email', asyncHandler((req, res) => {
  auth.verifyEmail(req.body?.token);
  res.json({ ok: true });
}));

r.post('/forgot-password', resetLimit, asyncHandler((req, res) => {
  auth.requestPasswordReset(req.body?.email);
  // Always the same response, so the endpoint doesn't reveal which emails exist.
  res.json({ ok: true, message: 'If an account exists for this email, a reset link has been sent.' });
}));

r.post('/reset-password', asyncHandler((req, res) => {
  auth.resetPassword(req.body?.token, req.body?.password);
  res.json({ ok: true });
}));

r.post('/change-password', requireUser, pwLimit, asyncHandler((req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!verifyPassword(String(currentPassword || ''), u.password_hash)) throw new HttpError(401, 'WRONG_PASSWORD', 'Current password is incorrect');
  auth.validatePassword(newPassword);
  db.prepare('UPDATE users SET password_hash=?, updated_at=? WHERE id=?').run(hashPassword(newPassword), now(), u.id);
  // Sign out every other device; keep the current session.
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(u.id, sha256(bearer(req)));
  res.json({ ok: true });
}));

r.patch('/profile', requireUser, asyncHandler((req, res) => {
  const { displayName, language, avatarUrl, notificationPrefs } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  const name = displayName !== undefined ? String(displayName).trim().slice(0, 40) : u.display_name;
  if (!name) throw badRequest('Display name cannot be empty');
  const lang = ['en', 'ar', 'es', 'fr', 'de', 'tr', 'hi'].includes(language) ? language : u.language;
  const avatar = avatarUrl !== undefined ? (avatarUrl && /^https:\/\//.test(avatarUrl) ? avatarUrl : null) : u.avatar_url;
  const prefs = notificationPrefs ? JSON.stringify(sanitizePrefs(notificationPrefs)) : u.notification_prefs;
  db.prepare('UPDATE users SET display_name=?, language=?, avatar_url=?, notification_prefs=?, updated_at=? WHERE id=?')
    .run(name, lang, avatar, prefs, now(), u.id);
  res.json({ user: auth.publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
}));

const PREF_KEYS = ['new_series', 'promotions', 'reward_events', 'spin_reset', 'subscription_reminder'];
function sanitizePrefs(p) {
  return Object.fromEntries(PREF_KEYS.map((k) => [k, p[k] !== false]));
}

r.post('/delete-account', requireUser, asyncHandler((req, res) => {
  const { password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (!verifyPassword(String(password || ''), u.password_hash)) throw new HttpError(401, 'WRONG_PASSWORD', 'Password is incorrect');
  audit({ actorId: u.id, action: 'user.delete_requested', targetType: 'user', targetId: u.id });
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(u.id);
  db.prepare("UPDATE users SET status='deleted', email=?, display_name='Deleted user', avatar_url=NULL, updated_at=? WHERE id=?")
    .run(`deleted+${u.id}@invalid.local`, now(), u.id);
  res.json({ ok: true, message: 'Your account has been deleted. Purchases and records required by law are retained as configured.' });
}));

export default r;
