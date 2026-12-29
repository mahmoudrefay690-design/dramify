import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { asyncHandler, requirePermission, clientIp } from '../middleware.js';
import { db, now, tx } from '../db.js';
import { badRequest, notFound, HttpError, toMs } from '../errors.js';
import { audit } from '../services/audit.js';
import { slugify, formatSeries } from '../services/content.js';
import { parseRewards, DEFAULT_REWARDS, assertCampaignExists, grantGoldCard } from '../services/wheel.js';
import { postTransaction } from '../services/wallet.js';
import { notify } from '../services/notifications.js';
import { config } from '../config.js';
import { randomFileName } from '../services/media.js';
import { DAILY_DEFAULTS } from '../services/daily.js';
import { publicUser } from '../services/auth.js';
import { rateLimit } from '../security.js';
import express from 'express';

const r = Router();
const j = (v, f) => JSON.stringify(v ?? f);
const bool = (v) => (v ? 1 : 0);
const str = (v, max = 500) => String(v ?? '').trim().slice(0, max);
const ok = (res, body = { ok: true }) => res.json(body);

// ---------------- Overview & analytics ----------------
r.get('/overview', requirePermission('analytics.read'), asyncHandler((_req, res) => {
  const day = now() - 86400000;
  const q = (sql, ...p) => db.prepare(sql).get(...p);
  res.json({
    users: q('SELECT COUNT(*) c FROM users WHERE status<>? ', 'deleted').c,
    newUsers24h: q('SELECT COUNT(*) c FROM users WHERE created_at>?', day).c,
    activeUsers24h: q('SELECT COUNT(DISTINCT user_id) c FROM watch_progress WHERE updated_at>?', day).c,
    videoViews: q('SELECT COALESCE(SUM(views),0) c FROM series').c,
    activeSubscriptions: q("SELECT COUNT(*) c FROM subscriptions WHERE status IN ('active','trialing') AND current_period_end>?", now()).c,
    dricoinSoldCents: q("SELECT COALESCE(SUM(amount_cents),0) c FROM payments WHERE kind='dricoin_package' AND status='succeeded'").c,
    dricoinCirculating: q('SELECT COALESCE(SUM(balance),0) c FROM dricoin_wallets').c,
    goldCardsIssued: q("SELECT COUNT(*) c FROM gold_cards WHERE source='wheel'").c,
    wheelSpins: q('SELECT COUNT(*) c FROM wheel_spins').c,
    openTickets: q("SELECT COUNT(*) c FROM support_tickets WHERE status IN ('open','pending')").c,
    openReports: q("SELECT COUNT(*) c FROM reports WHERE status='open'").c,
    rewardDistribution: db.prepare(`SELECT reward_label label, COUNT(*) count FROM wheel_spins GROUP BY reward_label ORDER BY count DESC`).all(),
    popularSeries: db.prepare('SELECT id, title, views, popularity FROM series ORDER BY views DESC LIMIT 8').all(),
    alerts: alerts(),
  });
}));

function alerts() {
  const out = [];
  const suspicious = db.prepare(`SELECT user_id, COUNT(*) c FROM dricoin_transactions WHERE created_at>? AND type IN ('daily_bonus','spin_reward') GROUP BY user_id HAVING c>200`).all(now() - 86400000);
  if (suspicious.length) out.push({ level: 'warning', text: `${suspicious.length} account(s) with unusually many reward credits in 24h` });
  const open = db.prepare("SELECT COUNT(*) c FROM reports WHERE status='open'").get().c;
  if (open > 0) out.push({ level: 'info', text: `${open} open content report(s)` });
  return out;
}

r.get('/audit', requirePermission('analytics.read'), asyncHandler((req, res) => {
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?').all(Math.min(Number(req.query.limit) || 100, 500));
  res.json({ items: rows.map((a) => ({ ...a, details: JSON.parse(a.details || '{}') })) });
}));

// ---------------- Categories ----------------
r.get('/categories', requirePermission('categories.read'), asyncHandler((_req, res) => {
  res.json({ items: db.prepare('SELECT * FROM categories ORDER BY position, name').all() });
}));

r.post('/categories', requirePermission('categories.write'), asyncHandler((req, res, ) => {
  const name = str(req.body?.name, 60);
  if (!name) throw badRequest('Name is required');
  const id = crypto.randomUUID();
  const pos = db.prepare('SELECT COALESCE(MAX(position),0)+1 p FROM categories').get().p;
  db.prepare('INSERT INTO categories (id, slug, name, position, hidden, created_at) VALUES (?, ?, ?, ?, 0, ?)')
    .run(id, slugify(name), name, pos, now());
  audit({ actorId: req.user.id, action: 'category.create', targetType: 'category', targetId: id, details: { name }, ip: clientIp(req) });
  res.status(201).json({ id });
}));

r.patch('/categories/:id', requirePermission('categories.write'), asyncHandler((req, res) => {
  const c = db.prepare('SELECT * FROM categories WHERE id=?').get(req.params.id);
  if (!c) throw notFound('Category not found');
  const name = req.body?.name !== undefined ? str(req.body.name, 60) : c.name;
  const hidden = req.body?.hidden !== undefined ? bool(req.body.hidden) : c.hidden;
  const position = req.body?.position !== undefined ? Number(req.body.position) : c.position;
  db.prepare('UPDATE categories SET name=?, hidden=?, position=?, slug=? WHERE id=?').run(name, hidden, position, slugify(name), c.id);
  audit({ actorId: req.user.id, action: 'category.update', targetType: 'category', targetId: c.id, details: req.body, ip: clientIp(req) });
  ok(res);
}));

r.delete('/categories/:id', requirePermission('categories.write'), asyncHandler((req, res) => {
  const info = db.prepare('DELETE FROM categories WHERE id=?').run(req.params.id);
  if (!info.changes) throw notFound('Category not found');
  audit({ actorId: req.user.id, action: 'category.delete', targetType: 'category', targetId: req.params.id, ip: clientIp(req) });
  ok(res);
}));

// ---------------- Series & episodes ----------------
r.get('/series', requirePermission('content.read'), asyncHandler((_req, res) => {
  const rows = db.prepare('SELECT * FROM series ORDER BY updated_at DESC').all();
  res.json({ items: rows.map((s) => ({ ...formatSeries(s), status: s.status, publishAt: s.publish_at, episodes: db.prepare('SELECT COUNT(*) c FROM episodes WHERE series_id=?').get(s.id).c })) });
}));

function seriesPayload(b, existing = {}) {
  const title = str(b.title ?? existing.title, 120);
  if (!title) throw badRequest('Title is required');
  return {
    title,
    synopsis: str(b.synopsis ?? existing.synopsis, 4000),
    language: str(b.language ?? existing.language ?? 'English', 40),
    subtitles: j(b.subtitles ?? JSON.parse(existing.subtitles || '[]'), []),
    cast: j(b.cast ?? JSON.parse(existing.cast_list || '[]'), []),
    tags: j(b.tags ?? JSON.parse(existing.tags || '[]'), []),
    contentRating: str(b.contentRating ?? existing.content_rating ?? '16+', 10),
    posterUrl: b.posterUrl ?? existing.poster_url ?? null,
    heroUrl: b.heroUrl ?? existing.hero_url ?? null,
    releaseStatus: ['ongoing', 'completed'].includes(b.releaseStatus) ? b.releaseStatus : (existing.release_status || 'ongoing'),
    isOriginal: bool(b.isOriginal ?? existing.is_original),
    subscriptionIncluded: bool(b.subscriptionIncluded ?? existing.subscription_included ?? 1),
    goldCardEligible: bool(b.goldCardEligible ?? existing.gold_card_eligible ?? 1),
    popularity: Number.isFinite(Number(b.popularity)) ? Number(b.popularity) : (existing.popularity || 0),
    publishAt: b.publishAt !== undefined ? toMs(b.publishAt) : (existing.publish_at ?? null),
  };
}

r.post('/series', requirePermission('content.write'), asyncHandler((req, res) => {
  const p = seriesPayload(req.body || {});
  const id = crypto.randomUUID();
  const t = now();
  const slug = slugify(req.body?.slug || p.title) + '-' + id.slice(0, 4);
  db.prepare(`INSERT INTO series (id, slug, title, synopsis, language, subtitles, cast_list, content_rating, tags, poster_url, hero_url,
    release_status, is_original, subscription_included, gold_card_eligible, status, publish_at, popularity, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft',?,?,?,?)`)
    .run(id, slug, p.title, p.synopsis, p.language, p.subtitles, p.cast, p.contentRating, p.tags, p.posterUrl, p.heroUrl,
      p.releaseStatus, p.isOriginal, p.subscriptionIncluded, p.goldCardEligible, p.publishAt, p.popularity, t, t);
  setCategories(id, req.body?.categoryIds);
  audit({ actorId: req.user.id, action: 'series.create', targetType: 'series', targetId: id, details: { title: p.title }, ip: clientIp(req) });
  res.status(201).json({ id, slug });
}));

function setCategories(seriesId, ids) {
  if (!Array.isArray(ids)) return;
  tx(() => {
    db.prepare('DELETE FROM series_categories WHERE series_id=?').run(seriesId);
    for (const cid of ids) {
      if (db.prepare('SELECT 1 FROM categories WHERE id=?').get(cid)) {
        db.prepare('INSERT OR IGNORE INTO series_categories (series_id, category_id) VALUES (?, ?)').run(seriesId, cid);
      }
    }
  });
}

r.get('/series/:id', requirePermission('content.read'), asyncHandler((req, res) => {
  const s = db.prepare('SELECT * FROM series WHERE id=?').get(req.params.id);
  if (!s) throw notFound('Series not found');
  const episodes = db.prepare('SELECT * FROM episodes WHERE series_id=? ORDER BY number').all(s.id);
  const cats = db.prepare('SELECT category_id FROM series_categories WHERE series_id=?').all(s.id).map((c) => c.category_id);
  res.json({ series: { ...formatSeries(s), status: s.status, publishAt: s.publish_at, categoryIds: cats }, episodes: episodes.map(adminEpisode) });
}));

function adminEpisode(e) {
  return { id: e.id, seriesId: e.series_id, number: e.number, title: e.title, durationSec: e.duration_sec,
    videoFile: e.video_file, thumbUrl: e.thumb_url, access: e.access, dricoinPrice: e.dricoin_price, status: e.status, publishAt: e.publish_at };
}

r.patch('/series/:id', requirePermission('content.write'), asyncHandler((req, res) => {
  const s = db.prepare('SELECT * FROM series WHERE id=?').get(req.params.id);
  if (!s) throw notFound('Series not found');
  const p = seriesPayload(req.body || {}, s);
  db.prepare(`UPDATE series SET title=?, synopsis=?, language=?, subtitles=?, cast_list=?, content_rating=?, tags=?, poster_url=?, hero_url=?,
    release_status=?, is_original=?, subscription_included=?, gold_card_eligible=?, popularity=?, publish_at=?, updated_at=? WHERE id=?`)
    .run(p.title, p.synopsis, p.language, p.subtitles, p.cast, p.contentRating, p.tags, p.posterUrl, p.heroUrl, p.releaseStatus,
      p.isOriginal, p.subscriptionIncluded, p.goldCardEligible, p.popularity, p.publishAt, now(), s.id);
  setCategories(s.id, req.body?.categoryIds);
  audit({ actorId: req.user.id, action: 'series.update', targetType: 'series', targetId: s.id, details: { fields: Object.keys(req.body || {}) }, ip: clientIp(req) });
  ok(res);
}));

r.post('/series/:id/publish', requirePermission('content.publish'), asyncHandler((req, res) => {
  const s = db.prepare('SELECT * FROM series WHERE id=?').get(req.params.id);
  if (!s) throw notFound('Series not found');
  const publish = req.body?.publish !== false;
  if (publish) {
    const count = db.prepare("SELECT COUNT(*) c FROM episodes WHERE series_id=? AND status='published'").get(s.id).c;
    if (count === 0) throw new HttpError(422, 'NO_EPISODES', 'Publish at least one episode before publishing the series');
  }
  db.prepare('UPDATE series SET status=?, updated_at=? WHERE id=?').run(publish ? 'published' : 'draft', now(), s.id);
  audit({ actorId: req.user.id, action: publish ? 'series.publish' : 'series.unpublish', targetType: 'series', targetId: s.id, ip: clientIp(req) });
  ok(res);
}));

r.delete('/series/:id', requirePermission('content.delete'), asyncHandler((req, res) => {
  const info = db.prepare('DELETE FROM series WHERE id=?').run(req.params.id);
  if (!info.changes) throw notFound('Series not found');
  audit({ actorId: req.user.id, action: 'series.delete', targetType: 'series', targetId: req.params.id, ip: clientIp(req) });
  ok(res);
}));

r.post('/series/:id/episodes', requirePermission('content.write'), asyncHandler((req, res) => {
  const s = db.prepare('SELECT * FROM series WHERE id=?').get(req.params.id);
  if (!s) throw notFound('Series not found');
  const b = req.body || {};
  const number = Number(b.number) || (db.prepare('SELECT COALESCE(MAX(number),0)+1 n FROM episodes WHERE series_id=?').get(s.id).n);
  const access = b.access === 'free' ? 'free' : 'premium';
  const price = access === 'premium' ? Math.max(0, Math.floor(Number(b.dricoinPrice) || 0)) : 0;
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO episodes (id, series_id, number, title, duration_sec, video_file, thumb_url, access, dricoin_price, status, publish_at, created_at, updated_at)
              VALUES (?,?,?,?,?,?,?,?,?,'draft',?,?,?)`)
    .run(id, s.id, number, str(b.title || `Episode ${number}`, 120), Math.max(0, Math.floor(Number(b.durationSec) || 0)),
      b.videoFile || null, b.thumbUrl || null, access, price, toMs(b.publishAt), now(), now());
  audit({ actorId: req.user.id, action: 'episode.create', targetType: 'episode', targetId: id, details: { series: s.id, number }, ip: clientIp(req) });
  res.status(201).json({ id, number });
}));

r.patch('/episodes/:id', requirePermission('content.write'), asyncHandler((req, res) => {
  const e = db.prepare('SELECT * FROM episodes WHERE id=?').get(req.params.id);
  if (!e) throw notFound('Episode not found');
  const b = req.body || {};
  const access = b.access !== undefined ? (b.access === 'free' ? 'free' : 'premium') : e.access;
  const price = access === 'free' ? 0 : Math.max(0, Math.floor(Number(b.dricoinPrice ?? e.dricoin_price) || 0));
  db.prepare(`UPDATE episodes SET number=?, title=?, duration_sec=?, video_file=?, thumb_url=?, access=?, dricoin_price=?, status=?,
    publish_at=?, updated_at=? WHERE id=?`)
    .run(b.number !== undefined ? Number(b.number) : e.number, b.title !== undefined ? str(b.title, 120) : e.title,
      b.durationSec !== undefined ? Math.max(0, Math.floor(Number(b.durationSec))) : e.duration_sec,
      b.videoFile !== undefined ? (b.videoFile || null) : e.video_file, b.thumbUrl !== undefined ? b.thumbUrl : e.thumb_url,
      access, price, b.status === 'published' ? 'published' : (b.status === 'draft' ? 'draft' : e.status),
      b.publishAt !== undefined ? toMs(b.publishAt) : e.publish_at, now(), e.id);
  audit({ actorId: req.user.id, action: 'episode.update', targetType: 'episode', targetId: e.id, details: b, ip: clientIp(req) });
  ok(res);
}));

r.delete('/episodes/:id', requirePermission('content.delete'), asyncHandler((req, res) => {
  const info = db.prepare('DELETE FROM episodes WHERE id=?').run(req.params.id);
  if (!info.changes) throw notFound('Episode not found');
  audit({ actorId: req.user.id, action: 'episode.delete', targetType: 'episode', targetId: req.params.id, ip: clientIp(req) });
  ok(res);
}));

// Upload an authorised video. Stored under a random name; served only via signed URLs.
const uploadLimit = rateLimit({ name: 'upload', windowMs: 60 * 60_000, max: 50 });
r.post('/media/video', requirePermission('content.write'), uploadLimit,
  express.raw({ type: ['video/mp4', 'video/quicktime', 'image/jpeg', 'image/png', 'image/webp'], limit: config.maxVideoBytes }),
  asyncHandler((req, res) => {
    const type = req.get('content-type');
    const ext = { 'video/mp4': '.mp4', 'video/quicktime': '.mov', 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[type];
    if (!ext || !Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Unsupported or empty file');
    const name = randomFileName(ext);
    const dir = path.join(config.mediaDir, ext.startsWith('.mp') || ext === '.mov' ? 'videos' : 'images');
    fs.mkdirSync(dir, { recursive: true });
    const rel = path.join(path.basename(dir), name);
    fs.writeFileSync(path.join(config.mediaDir, rel), req.body);
    audit({ actorId: req.user.id, action: 'media.upload', targetType: 'media', targetId: rel, details: { bytes: req.body.length }, ip: clientIp(req) });
    res.status(201).json({ file: rel });
  }));

// ---------------- Home sections ----------------
r.get('/home-sections', requirePermission('home.write'), asyncHandler((_req, res) => {
  const sections = db.prepare('SELECT * FROM home_sections ORDER BY position').all().map((s) => ({
    ...s, visible: !!s.visible,
    items: db.prepare('SELECT series_id, position FROM home_section_items WHERE section_id=? ORDER BY position').all(s.id),
  }));
  res.json({ items: sections });
}));

r.post('/home-sections', requirePermission('home.write'), asyncHandler((req, res) => {
  const b = req.body || {};
  const id = crypto.randomUUID();
  const pos = db.prepare('SELECT COALESCE(MAX(position),0)+1 p FROM home_sections').get().p;
  db.prepare('INSERT INTO home_sections (id, title, kind, position, visible, item_limit) VALUES (?,?,?,?,1,?)')
    .run(id, str(b.title, 80) || 'New section', ['curated', 'featured', 'trending', 'popular', 'new', 'continue', 'recommended', 'most_watched', 'originals', 'completed', 'recent', 'free', 'premium', 'short', 'drama_of_day'].includes(b.kind) ? b.kind : 'curated', pos, Math.min(30, Number(b.itemLimit) || 12));
  audit({ actorId: req.user.id, action: 'home.create', targetType: 'home_section', targetId: id, ip: clientIp(req) });
  res.status(201).json({ id });
}));

r.patch('/home-sections/:id', requirePermission('home.write'), asyncHandler((req, res) => {
  const s = db.prepare('SELECT * FROM home_sections WHERE id=?').get(req.params.id);
  if (!s) throw notFound('Section not found');
  const b = req.body || {};
  db.prepare('UPDATE home_sections SET title=?, position=?, visible=?, item_limit=? WHERE id=?').run(
    b.title !== undefined ? str(b.title, 80) : s.title,
    b.position !== undefined ? Number(b.position) : s.position,
    b.visible !== undefined ? bool(b.visible) : s.visible,
    b.itemLimit !== undefined ? Math.min(30, Number(b.itemLimit) || 12) : s.item_limit,
    s.id);
  if (Array.isArray(b.seriesIds)) {
    tx(() => {
      db.prepare('DELETE FROM home_section_items WHERE section_id=?').run(s.id);
      b.seriesIds.forEach((sid, i) => {
        if (db.prepare('SELECT 1 FROM series WHERE id=?').get(sid)) {
          db.prepare('INSERT INTO home_section_items (section_id, series_id, position) VALUES (?,?,?)').run(s.id, sid, i);
        }
      });
    });
  }
  audit({ actorId: req.user.id, action: 'home.update', targetType: 'home_section', targetId: s.id, details: b, ip: clientIp(req) });
  ok(res);
}));

r.delete('/home-sections/:id', requirePermission('home.write'), asyncHandler((req, res) => {
  db.prepare('DELETE FROM home_sections WHERE id=?').run(req.params.id);
  audit({ actorId: req.user.id, action: 'home.delete', targetType: 'home_section', targetId: req.params.id, ip: clientIp(req) });
  ok(res);
}));

// ---------------- Dricoin management ----------------
r.get('/dricoin/packages', requirePermission('dricoin.read'), asyncHandler((_req, res) => {
  res.json({ items: db.prepare('SELECT * FROM dricoin_packages ORDER BY position').all() });
}));

r.post('/dricoin/packages', requirePermission('dricoin.write'), asyncHandler((req, res) => {
  const b = req.body || {};
  const dricoin = Math.floor(Number(b.dricoinAmount));
  const price = Math.floor(Number(b.priceCents));
  if (!(dricoin > 0) || !(price > 0)) throw badRequest('Amount and price must be positive');
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO dricoin_packages (id, name, dricoin_amount, bonus_amount, price_cents, currency, store_sku, active, position) VALUES (?,?,?,?,?,?,?,1,?)')
    .run(id, str(b.name, 60) || `${dricoin} DRC`, dricoin, Math.max(0, Math.floor(Number(b.bonusAmount) || 0)), price,
      str(b.currency || 'USD', 3).toUpperCase(), b.storeSku || null, db.prepare('SELECT COALESCE(MAX(position),0)+1 p FROM dricoin_packages').get().p);
  audit({ actorId: req.user.id, action: 'dricoin.package.create', targetType: 'dricoin_package', targetId: id, ip: clientIp(req) });
  res.status(201).json({ id });
}));

r.patch('/dricoin/packages/:id', requirePermission('dricoin.write'), asyncHandler((req, res) => {
  const p = db.prepare('SELECT * FROM dricoin_packages WHERE id=?').get(req.params.id);
  if (!p) throw notFound('Package not found');
  const b = req.body || {};
  db.prepare('UPDATE dricoin_packages SET name=?, dricoin_amount=?, bonus_amount=?, price_cents=?, active=? WHERE id=?').run(
    b.name ?? p.name, b.dricoinAmount ?? p.dricoin_amount, b.bonusAmount ?? p.bonus_amount, b.priceCents ?? p.price_cents,
    b.active !== undefined ? bool(b.active) : p.active, p.id);
  audit({ actorId: req.user.id, action: 'dricoin.package.update', targetType: 'dricoin_package', targetId: p.id, details: b, ip: clientIp(req) });
  ok(res);
}));

r.post('/users/:id/dricoin-adjust', requirePermission('dricoin.write'), asyncHandler((req, res) => {
  const amount = Math.floor(Number(req.body?.amount));
  const reason = str(req.body?.reason, 200);
  if (!reason) throw badRequest('A reason is required for every manual adjustment');
  if (!Number.isInteger(amount) || amount === 0) throw badRequest('Amount must be a non-zero whole number');
  const user = db.prepare('SELECT id FROM users WHERE id=?').get(req.params.id);
  if (!user) throw notFound('User not found');
  const txRow = postTransaction({
    userId: user.id, type: 'admin_adjustment', direction: amount > 0 ? 'credit' : 'debit', amount: Math.abs(amount),
    refType: 'admin', refId: req.user.id, idempotencyKey: `admin:${crypto.randomUUID()}`, note: reason, actorId: req.user.id,
  });
  audit({ actorId: req.user.id, action: 'dricoin.adjust', targetType: 'user', targetId: user.id, details: { amount, reason }, ip: clientIp(req) });
  notify(user.id, { type: 'reward_events', title: 'Dricoin balance updated', body: `${amount > 0 ? '+' : '-'}${Math.abs(amount)} DRC · ${reason}` });
  res.json({ transaction: txRow });
}));

r.get('/dricoin/transactions', requirePermission('dricoin.read'), asyncHandler((req, res) => {
  const rows = db.prepare('SELECT t.*, u.email FROM dricoin_transactions t JOIN users u ON u.id=t.user_id ORDER BY t.created_at DESC LIMIT 200').all();
  res.json({ items: rows });
}));

r.get('/dricoin/settings', requirePermission('dricoin.read'), asyncHandler((_req, res) => {
  res.json({ daily: settingOr('daily_bonus', DAILY_DEFAULTS) });
}));

r.put('/dricoin/settings/daily', requirePermission('dricoin.write'), asyncHandler((req, res) => {
  const v = { base: clampInt(req.body?.base, 0, 1000), step: clampInt(req.body?.step, 0, 100), cap: clampInt(req.body?.cap, 0, 1000) };
  setSetting('daily_bonus', v);
  audit({ actorId: req.user.id, action: 'dricoin.daily.update', details: v, ip: clientIp(req) });
  ok(res);
}));

const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.floor(Number(v) || 0)));

function settingOr(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key=?').get(key);
  return row ? JSON.parse(row.value) : fallback;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at')
    .run(key, JSON.stringify(value), now());
}

// ---------------- Subscription plans ----------------
r.get('/plans', requirePermission('subscriptions.read'), asyncHandler((_req, res) => {
  res.json({ items: db.prepare('SELECT * FROM subscription_plans').all().map((p) => ({ ...p, benefits: JSON.parse(p.benefits), regions: JSON.parse(p.regions) })) });
}));

r.post('/plans', requirePermission('subscriptions.write'), asyncHandler((req, res) => {
  const b = req.body || {};
  const price = Math.floor(Number(b.priceCents));
  if (!(price >= 0)) throw badRequest('Price is required');
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO subscription_plans (id, name, price_cents, currency, duration_days, trial_days, benefits, regions, store_sku, active)
              VALUES (?,?,?,?,?,?,?,?,?,1)`)
    .run(id, str(b.name, 60) || 'Premium', price, str(b.currency || 'USD', 3).toUpperCase(), clampInt(b.durationDays || 30, 1, 366),
      clampInt(b.trialDays || 0, 0, 60), j(b.benefits, []), j(b.regions, ['*']), b.storeSku || null);
  audit({ actorId: req.user.id, action: 'plan.create', targetType: 'plan', targetId: id, ip: clientIp(req) });
  res.status(201).json({ id });
}));

r.patch('/plans/:id', requirePermission('subscriptions.write'), asyncHandler((req, res) => {
  const p = db.prepare('SELECT * FROM subscription_plans WHERE id=?').get(req.params.id);
  if (!p) throw notFound('Plan not found');
  const b = req.body || {};
  db.prepare('UPDATE subscription_plans SET name=?, price_cents=?, duration_days=?, trial_days=?, benefits=?, regions=?, active=? WHERE id=?').run(
    b.name ?? p.name, b.priceCents ?? p.price_cents, b.durationDays ?? p.duration_days, b.trialDays ?? p.trial_days,
    b.benefits ? j(b.benefits, []) : p.benefits, b.regions ? j(b.regions, ['*']) : p.regions,
    b.active !== undefined ? bool(b.active) : p.active, p.id);
  audit({ actorId: req.user.id, action: 'plan.update', targetType: 'plan', targetId: p.id, details: b, ip: clientIp(req) });
  ok(res);
}));

r.get('/subscriptions', requirePermission('subscriptions.read'), asyncHandler((_req, res) => {
  res.json({ items: db.prepare(`SELECT s.*, u.email, p.name plan_name FROM subscriptions s JOIN users u ON u.id=s.user_id
    JOIN subscription_plans p ON p.id=s.plan_id ORDER BY s.created_at DESC LIMIT 200`).all() });
}));

// ---------------- Wheel campaigns ----------------
r.get('/wheel/campaigns', requirePermission('wheel.read'), asyncHandler((_req, res) => {
  const rows = db.prepare('SELECT * FROM wheel_campaigns ORDER BY created_at DESC').all();
  res.json({ items: rows.map(formatCampaign) });
}));

function formatCampaign(c) {
  return {
    id: c.id, name: c.name, status: c.status, maxSpins: c.max_spins, resetMode: c.reset_mode, resetVersion: c.reset_version,
    goldCardDays: c.gold_card_days, goldCardActivation: c.gold_card_activation, rewards: parseRewards(c.rewards),
    startsAt: c.starts_at, endsAt: c.ends_at,
  };
}

function campaignPayload(b, existing = null) {
  const rewards = b.rewards !== undefined ? b.rewards : parseRewards(existing?.rewards);
  if (!Array.isArray(rewards) || !rewards.length) throw badRequest('A wheel needs at least one reward');
  const cleaned = rewards.map((r, i) => ({
    id: str(r.id || `r${i}`, 40),
    type: ['gold_card', 'dricoin', 'try_again', 'bonus'].includes(r.type) ? r.type : 'try_again',
    label: str(r.label, 60) || 'Reward',
    amount: clampInt(r.amount, 0, 100000),
    weight: clampInt(r.weight, 0, 100000),
  }));
  if (!cleaned.some((r) => r.weight > 0)) throw badRequest('At least one reward needs a weight above 0');
  const maxSpins = b.maxSpins !== undefined ? clampInt(b.maxSpins, 1, 50) : (existing?.max_spins ?? 5);
  const resetMode = ['daily', 'weekly', 'event', 'manual'].includes(b.resetMode) ? b.resetMode : (existing?.reset_mode ?? 'weekly');
  return {
    name: str(b.name ?? existing?.name ?? 'Golden Wheel', 80),
    maxSpins,
    resetMode,
    goldCardDays: b.goldCardDays !== undefined ? clampInt(b.goldCardDays, 1, 60) : (existing?.gold_card_days ?? 7),
    goldCardActivation: ['on_issue', 'on_activate'].includes(b.goldCardActivation) ? b.goldCardActivation : (existing?.gold_card_activation ?? 'on_issue'),
    rewards: JSON.stringify(cleaned),
    startsAt: b.startsAt !== undefined ? toMs(b.startsAt) : (existing?.starts_at ?? null),
    endsAt: b.endsAt !== undefined ? toMs(b.endsAt) : (existing?.ends_at ?? null),
  };
}

r.post('/wheel/campaigns', requirePermission('wheel.write'), asyncHandler((req, res) => {
  const p = campaignPayload(req.body || {});
  const id = crypto.randomUUID();
  db.prepare(`INSERT INTO wheel_campaigns (id, name, status, max_spins, reset_mode, reset_version, gold_card_days, gold_card_activation, rewards, starts_at, ends_at, created_at, updated_at)
              VALUES (?, ?, 'draft', ?, ?, 1, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, p.name, p.maxSpins, p.resetMode, p.goldCardDays, p.goldCardActivation, p.rewards, p.startsAt, p.endsAt, now(), now());
  audit({ actorId: req.user.id, action: 'wheel.campaign.create', targetType: 'wheel_campaign', targetId: id, details: { name: p.name, maxSpins: p.maxSpins }, ip: clientIp(req) });
  res.status(201).json({ id });
}));

r.patch('/wheel/campaigns/:id', requirePermission('wheel.write'), asyncHandler((req, res) => {
  const c = assertCampaignExists(req.params.id);
  const p = campaignPayload(req.body || {}, c);
  const status = ['draft', 'active', 'paused', 'ended'].includes(req.body?.status) ? req.body.status : c.status;
  // Changing the reset rule starts a new cycle for everyone (admin reset) so old allowances don't carry over.
  const resetVersion = req.body?.resetNow ? c.reset_version + 1 : c.reset_version;
  if (status === 'active') {
    const other = db.prepare("SELECT id FROM wheel_campaigns WHERE status='active' AND id<>?").get(c.id);
    if (other) throw new HttpError(409, 'ANOTHER_ACTIVE', 'Only one wheel campaign can be active at a time. Pause the other first.');
  }
  db.prepare(`UPDATE wheel_campaigns SET name=?, status=?, max_spins=?, reset_mode=?, reset_version=?, gold_card_days=?, gold_card_activation=?,
    rewards=?, starts_at=?, ends_at=?, updated_at=? WHERE id=?`)
    .run(p.name, status, p.maxSpins, p.resetMode, resetVersion, p.goldCardDays, p.goldCardActivation, p.rewards, p.startsAt, p.endsAt, now(), c.id);
  audit({ actorId: req.user.id, action: 'wheel.campaign.update', targetType: 'wheel_campaign', targetId: c.id, details: { status, resetNow: !!req.body?.resetNow }, ip: clientIp(req) });
  ok(res);
}));

r.get('/wheel/stats', requirePermission('wheel.read'), asyncHandler((_req, res) => {
  res.json({
    spins: db.prepare('SELECT COUNT(*) c FROM wheel_spins').get().c,
    distribution: db.prepare('SELECT reward_label label, reward_type type, COUNT(*) count FROM wheel_spins GROUP BY reward_label, reward_type').all(),
    goldCardsIssued: db.prepare("SELECT COUNT(*) c FROM gold_cards WHERE source='wheel'").get().c,
    defaults: DEFAULT_REWARDS,
  });
}));

// ---------------- Users ----------------
r.get('/users', requirePermission('users.read'), asyncHandler((req, res) => {
  const q = str(req.query.q, 100);
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  const rows = db.prepare(`SELECT id, email, display_name, role, status, created_at, email_verified_at FROM users
    WHERE (? = '' OR email LIKE ? ESCAPE '\\' OR display_name LIKE ? ESCAPE '\\') ORDER BY created_at DESC LIMIT 100`).all(q, like, like);
  res.json({ items: rows });
}));

r.get('/users/:id', requirePermission('users.read'), asyncHandler((req, res) => {
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.params.id);
  if (!u) throw notFound('User not found');
  const wallet = db.prepare('SELECT * FROM dricoin_wallets WHERE user_id=?').get(u.id);
  res.json({
    user: publicUser(u),
    status: u.status,
    wallet,
    transactions: db.prepare('SELECT * FROM dricoin_transactions WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(u.id),
    goldCards: db.prepare('SELECT * FROM gold_cards WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(u.id),
    subscriptions: db.prepare('SELECT * FROM subscriptions WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(u.id),
    spins: db.prepare('SELECT * FROM wheel_spins WHERE user_id=? ORDER BY created_at DESC LIMIT 50').all(u.id),
  });
}));

r.post('/users/:id/suspend', requirePermission('users.suspend'), asyncHandler((req, res) => {
  const suspend = req.body?.suspend !== false;
  const reason = str(req.body?.reason, 200);
  if (suspend && !reason) throw badRequest('A reason is required to suspend an account');
  if (req.params.id === req.user.id) throw badRequest('You cannot suspend your own account');
  const info = db.prepare('UPDATE users SET status=?, updated_at=? WHERE id=? AND status<>?')
    .run(suspend ? 'suspended' : 'active', now(), req.params.id, 'deleted');
  if (!info.changes) throw notFound('User not found');
  if (suspend) db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.params.id);
  audit({ actorId: req.user.id, action: suspend ? 'user.suspend' : 'user.reactivate', targetType: 'user', targetId: req.params.id, details: { reason }, ip: clientIp(req) });
  ok(res);
}));

r.patch('/users/:id/role', requirePermission('users.roles'), asyncHandler((req, res) => {
  const role = req.body?.role;
  const roles = ['user', 'super_admin', 'content_manager', 'support_agent', 'finance_manager', 'marketing_manager'];
  if (!roles.includes(role)) throw badRequest('Unknown role');
  if (req.params.id === req.user.id) throw badRequest('You cannot change your own role');
  db.prepare('UPDATE users SET role=?, updated_at=? WHERE id=?').run(role, now(), req.params.id);
  audit({ actorId: req.user.id, action: 'user.role', targetType: 'user', targetId: req.params.id, details: { role }, ip: clientIp(req) });
  ok(res);
}));

r.post('/users/:id/gold-card', requirePermission('users.write'), asyncHandler((req, res) => {
  const days = clampInt(req.body?.days || 7, 1, 60);
  const reason = str(req.body?.reason, 200);
  if (!reason) throw badRequest('A reason is required');
  const user = db.prepare('SELECT id FROM users WHERE id=?').get(req.params.id);
  if (!user) throw notFound('User not found');
  const card = grantGoldCard({ userId: user.id, days, source: 'admin', sourceRef: req.user.id });
  audit({ actorId: req.user.id, action: 'user.gold_card_grant', targetType: 'user', targetId: user.id, details: { days, reason }, ip: clientIp(req) });
  res.status(201).json({ card: { id: card.id, status: card.status, startsAt: card.starts_at, expiresAt: card.expires_at } });
}));

// ---------------- Reports ----------------
r.get('/reports', requirePermission('support.read'), asyncHandler((_req, res) => {
  res.json({ items: db.prepare(`SELECT r.*, u.email, s.title series_title FROM reports r JOIN users u ON u.id=r.user_id
    LEFT JOIN series s ON s.id=r.series_id ORDER BY r.created_at DESC LIMIT 200`).all() });
}));

r.patch('/reports/:id', requirePermission('support.write'), asyncHandler((req, res) => {
  const status = ['reviewed', 'dismissed', 'open'].includes(req.body?.status) ? req.body.status : null;
  if (!status) throw badRequest('Invalid status');
  db.prepare('UPDATE reports SET status=? WHERE id=?').run(status, req.params.id);
  audit({ actorId: req.user.id, action: 'report.update', targetType: 'report', targetId: req.params.id, details: { status }, ip: clientIp(req) });
  ok(res);
}));

export default r;
