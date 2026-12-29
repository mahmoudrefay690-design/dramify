// Each test file runs in its own process with a temp database, so tests never touch real data.
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { hashPassword } from '../src/security.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dramify-test-'));
process.env.DB_PATH = path.join(dir, 'test.db');
process.env.MEDIA_DIR = path.join(dir, 'media');
process.env.DRAMIFY_SECRET = process.env.DRAMIFY_SECRET || crypto.randomBytes(32).toString('hex');
process.env.SEED_DEMO = '0';
process.env.REQUIRE_VERIFIED_EMAIL = '0';
process.env.GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || 'test-client.apps.googleusercontent.com';
process.env.OWNER_EMAILS = process.env.OWNER_EMAILS || 'owner@example.com';

export async function fresh() {
  const { db, now } = await import('../src/db.js');
  // Clear everything between tests (order respects foreign keys).
  for (const t of ['wheel_spins', 'wheel_allowances', 'gold_cards', 'daily_claims', 'reward_events', 'dricoin_transactions',
    'dricoin_wallets', 'episode_unlocks', 'watch_progress', 'episodes', 'series', 'categories', 'subscriptions', 'subscription_plans',
    'payments', 'payment_events', 'wheel_campaigns', 'sessions', 'one_time_tokens', 'email_outbox', 'notifications', 'audit_logs',
    'users', 'settings', 'dricoin_packages', 'support_tickets', 'ticket_messages', 'reports', 'search_history', 'watchlist', 'likes',
    'home_section_items', 'home_sections']) {
    db.exec(`DELETE FROM ${t}`);
  }
  return { db, now };
}

export function makeUser(db, { role = 'user', email } = {}) {
  const id = crypto.randomUUID();
  const e = email || `${id.slice(0, 8)}@test.local`;
  const t = Date.now();
  db.prepare(`INSERT INTO users (id, email, password_hash, display_name, role, email_verified_at, created_at, updated_at)
              VALUES (?, ?, ?, 'T', ?, ?, ?, ?)`).run(id, e, hashPassword('Passw0rd1'), role, t, t, t);
  db.prepare('INSERT OR IGNORE INTO dricoin_wallets (user_id, balance, updated_at) VALUES (?, 0, ?)').run(id, t);
  return id;
}

export function makeSeries(db, { access = 'premium', price = 20, subscriptionIncluded = 1, goldCardEligible = 1 } = {}) {
  const sid = crypto.randomUUID();
  const eid = crypto.randomUUID();
  const t = Date.now();
  db.prepare(`INSERT INTO series (id, slug, title, status, subscription_included, gold_card_eligible, created_at, updated_at)
              VALUES (?, ?, 'S', 'published', ?, ?, ?, ?)`).run(sid, `s-${sid.slice(0, 6)}`, subscriptionIncluded, goldCardEligible, t, t);
  db.prepare(`INSERT INTO episodes (id, series_id, number, title, duration_sec, access, dricoin_price, status, created_at, updated_at)
              VALUES (?, ?, 1, 'E1', 60, ?, ?, 'published', ?, ?)`).run(eid, sid, access, access === 'free' ? 0 : price, t, t);
  return { seriesId: sid, episodeId: eid };
}

export function makeCampaign(db, { maxSpins = 5, rewards, goldCardDays = 7, activation = 'on_issue', resetMode = 'manual' } = {}) {
  const id = crypto.randomUUID();
  const t = Date.now();
  db.prepare(`INSERT INTO wheel_campaigns (id, name, status, max_spins, reset_mode, reset_version, gold_card_days, gold_card_activation, rewards, created_at, updated_at)
              VALUES (?, 'C', 'active', ?, ?, 1, ?, ?, ?, ?, ?)`)
    .run(id, maxSpins, resetMode, goldCardDays, activation, JSON.stringify(rewards), t, t);
  return id;
}
