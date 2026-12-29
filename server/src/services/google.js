import crypto from 'node:crypto';
import { HttpError } from '../errors.js';
import { config } from '../config.js';

// Google Identity Services gives the browser a signed ID token (a JWT).
// The server checks its signature with Google's public keys, plus issuer, audience, expiry and verified email.
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const KEY_TTL_MS = 60 * 60_000;

let keyCache = { keys: null, fetchedAt: 0 };
let keySource = null; // Replaced in tests with a local key set.

export function setGoogleKeySource(fn) { keySource = fn; keyCache = { keys: null, fetchedAt: 0 }; }

async function fetchKeys() {
  if (keySource) return keySource();
  const res = await fetch(JWKS_URL, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new HttpError(503, 'GOOGLE_UNAVAILABLE', 'Google sign-in is temporarily unavailable');
  const body = await res.json();
  return body.keys || [];
}

async function getKey(kid, { refreshed = false } = {}) {
  const stale = Date.now() - keyCache.fetchedAt > KEY_TTL_MS;
  if (!keyCache.keys || stale) {
    keyCache = { keys: await fetchKeys(), fetchedAt: Date.now() };
  }
  const jwk = keyCache.keys.find((k) => k.kid === kid);
  if (jwk) return jwk;
  // Unknown key id: Google may have rotated keys, so refresh once.
  if (refreshed) return null;
  keyCache = { keys: null, fetchedAt: 0 };
  return getKey(kid, { refreshed: true });
}

const b64json = (s) => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

/** Returns { sub, email, name, picture } for a valid Google ID token, or throws 401. */
export async function verifyGoogleIdToken(credential) {
  const invalid = () => new HttpError(401, 'GOOGLE_TOKEN_INVALID', 'Google sign-in could not be verified. Please try again.');
  if (!config.googleClientId) throw new HttpError(503, 'GOOGLE_NOT_CONFIGURED', 'Google sign-in is not configured');
  if (typeof credential !== 'string' || credential.length > 4096) throw invalid();

  const parts = credential.split('.');
  if (parts.length !== 3) throw invalid();
  let header; let payload;
  try { header = b64json(parts[0]); payload = b64json(parts[1]); } catch { throw invalid(); }
  if (header.alg !== 'RS256' || !header.kid) throw invalid();

  const jwk = await getKey(header.kid);
  if (!jwk) throw invalid();
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const ok = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'));
  if (!ok) throw invalid();

  const nowSec = Math.floor(Date.now() / 1000);
  if (!ISSUERS.includes(payload.iss)) throw invalid();
  if (payload.aud !== config.googleClientId) throw invalid();
  if (typeof payload.exp !== 'number' || payload.exp < nowSec) throw invalid();
  if (typeof payload.iat === 'number' && payload.iat > nowSec + 300) throw invalid();
  if (!payload.sub || !payload.email) throw invalid();
  if (payload.email_verified !== true) {
    throw new HttpError(403, 'EMAIL_NOT_VERIFIED', 'Your Google email is not verified');
  }
  return {
    sub: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    name: payload.name ? String(payload.name) : null,
    picture: typeof payload.picture === 'string' && payload.picture.startsWith('https://') ? payload.picture : null,
  };
}

/** Lowercased owner emails from OWNER_EMAILS (comma-separated). Owners get the super_admin role on Google sign-in. */
export function ownerEmails() {
  return new Set(config.ownerEmails);
}
