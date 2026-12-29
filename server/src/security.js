import crypto from 'node:crypto';
import { config } from './config.js';
import { HttpError } from './errors.js';

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, SCRYPT);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, saltB64, hashB64] = stored.split('$');
  const expected = Buffer.from(hashB64, 'base64');
  const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, SCRYPT);
  return crypto.timingSafeEqual(actual, expected);
}

export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

export function sign(data, purpose = 'generic') {
  return crypto.createHmac('sha256', config.secret).update(`${purpose}|${data}`).digest('hex');
}

export function safeEqualHex(a, b) {
  const ba = Buffer.from(String(a || ''), 'hex');
  const bb = Buffer.from(String(b || ''), 'hex');
  return ba.length === bb.length && ba.length > 0 && crypto.timingSafeEqual(ba, bb);
}

/** Fixed-window in-memory rate limiter keyed by route + client address. */
export function rateLimit({ name, windowMs = 60_000, max = 30 }) {
  const hits = new Map();
  setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [k, v] of hits) if (v.start < cutoff) hits.delete(k);
  }, windowMs).unref();
  return (req, _res, next) => {
    const key = `${name}:${req.ip}:${req.user?.id || ''}`;
    const nowMs = Date.now();
    let entry = hits.get(key);
    if (!entry || nowMs - entry.start >= windowMs) entry = { start: nowMs, count: 0 };
    entry.count += 1;
    hits.set(key, entry);
    if (entry.count > max) {
      return next(new HttpError(429, 'RATE_LIMITED', 'Too many requests, please slow down'));
    }
    next();
  };
}
