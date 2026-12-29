import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const isProd = process.env.NODE_ENV === 'production';

function loadSecret() {
  if (process.env.DRAMIFY_SECRET) return process.env.DRAMIFY_SECRET;
  if (isProd) throw new Error('DRAMIFY_SECRET must be set in production');
  // Development only: generate once and persist in data/ (git-ignored).
  const file = path.join(root, 'data', '.dev-secret');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

export const config = {
  root,
  isProd,
  port: Number(process.env.PORT || 3000),
  dbPath: process.env.DB_PATH || path.join(root, 'data', 'dramify.db'),
  mediaDir: process.env.MEDIA_DIR || path.join(root, 'media'),
  webDist: path.join(root, 'web', 'dist'),
  secret: loadSecret(),
  // 'sandbox' = built-in test checkout (never for production). 'provider' = real gateway, fulfilled via signed webhooks.
  paymentMode: process.env.PAYMENT_MODE || 'sandbox',
  webhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || '',
  sessionDays: 30,
  mediaUrlTtlSec: 600,
  requireVerifiedEmail: process.env.REQUIRE_VERIFIED_EMAIL !== '0',
  seedDemo: process.env.SEED_DEMO !== '0',
  maxVideoBytes: 500 * 1024 * 1024,
  // Google sign-in: only the OAuth client ID is needed (no client secret for ID-token sign-in).
  googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
  // Owner accounts: Google emails that become super_admin when they sign in with Google.
  ownerEmails: (process.env.OWNER_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
};

if (config.paymentMode === 'sandbox' && isProd) {
  throw new Error('PAYMENT_MODE=sandbox is not allowed in production');
}
