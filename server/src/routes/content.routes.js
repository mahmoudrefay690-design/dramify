import { Router } from 'express';
import { asyncHandler, requireUser } from '../middleware.js';
import * as content from '../services/content.js';
import { db, now } from '../db.js';
import { badRequest, notFound } from '../errors.js';
import { rateLimit } from '../security.js';
import { activeSubscription, activeGoldCards, getAccess, assertCanWatch } from '../services/access.js';
import { getWallet, listTransactions } from '../services/wallet.js';
import { signMediaUrl } from '../services/media.js';

const r = Router();

r.get('/categories', asyncHandler((_req, res) => res.json({ categories: content.listCategories() })));

r.get('/home', asyncHandler((req, res) => {
  const userId = req.user?.id || null;
  res.json({ sections: content.homeSections(userId) });
}));

r.get('/discover', asyncHandler((req, res) => {
  const { q, language, access, status, sort, category } = req.query;
  let items = content.searchSeries({ q, language, access, status, sort, userId: req.user?.id, limit: 60 });
  if (category) items = items.filter((s) => s.categories.some((c) => c.slug === category));
  res.json({ items, categories: content.listCategories() });
}));

r.get('/search', rateLimit({ name: 'search', windowMs: 60_000, max: 120 }), asyncHandler((req, res) => {
  const { q, language, access, status, sort } = req.query;
  res.json({ items: content.searchSeries({ q, language, access, status, sort, userId: req.user?.id }) });
}));

r.get('/search/suggest', asyncHandler((req, res) => res.json({ suggestions: content.searchSuggestions(req.query.q) })));

r.get('/search/history', requireUser, asyncHandler((req, res) => res.json({ history: content.searchHistory(req.user.id) })));
r.delete('/search/history', requireUser, asyncHandler((req, res) => {
  content.clearSearchHistory(req.user.id);
  res.json({ ok: true });
}));

r.get('/series/:key', asyncHandler((req, res) => {
  res.json({ series: content.seriesDetail(req.params.key, req.user?.id || null) });
}));

r.post('/series/:key/watchlist', requireUser, asyncHandler((req, res) => {
  res.json(content.toggleWatchlist(req.user.id, req.params.key, req.body?.on !== false));
}));

r.post('/series/:key/like', requireUser, asyncHandler((req, res) => {
  res.json(content.toggleLike(req.user.id, req.params.key, req.body?.on !== false));
}));

r.post('/series/:key/report', requireUser, rateLimit({ name: 'report', windowMs: 60 * 60_000, max: 20 }), asyncHandler((req, res) => {
  res.json(content.reportContent(req.user.id, { seriesId: req.params.key, episodeId: req.body?.episodeId, reason: req.body?.reason }));
}));

r.get('/watchlist', requireUser, asyncHandler((req, res) => res.json({ items: content.watchlist(req.user.id) })));

r.get('/continue', requireUser, asyncHandler((req, res) => res.json({ items: content.continueWatching(req.user.id) })));

r.get('/history', requireUser, asyncHandler((req, res) => res.json({ items: content.recentlyWatchedHistory(req.user.id) })));

/** Playback: the server checks access, then issues a short-lived signed media URL. */
r.get('/episodes/:id/playback', requireUser, asyncHandler((req, res) => {
  const ep = db.prepare("SELECT * FROM episodes WHERE id=? AND status='published'").get(req.params.id);
  if (!ep) throw notFound('Episode not found');
  const access = assertCanWatch(req.user.id, ep);
  const progress = db.prepare('SELECT position_sec, completed FROM watch_progress WHERE user_id=? AND episode_id=?').get(req.user.id, ep.id);
  res.json({
    episode: content.formatEpisode(ep, access),
    access,
    media: ep.video_file ? signMediaUrl(ep.video_file) : null,
    resumeAt: progress && !progress.completed ? progress.position_sec : 0,
    subtitles: JSON.parse(db.prepare('SELECT subtitles FROM series WHERE id=?').get(ep.series_id).subtitles || '[]'),
  });
}));

r.post('/episodes/:id/progress', requireUser, rateLimit({ name: 'progress', windowMs: 60_000, max: 240 }), asyncHandler((req, res) => {
  res.json(content.saveProgress(req.user.id, req.params.id, req.body || {}));
}));

r.get('/episodes/:id/access', requireUser, asyncHandler((req, res) => {
  const ep = db.prepare('SELECT * FROM episodes WHERE id=?').get(req.params.id);
  if (!ep) throw notFound('Episode not found');
  res.json({ access: getAccess(req.user.id, ep) });
}));

// ---------- Me: wallet, subscription, Gold Card, notifications ----------
r.get('/me/summary', requireUser, asyncHandler((req, res) => {
  const w = getWallet(req.user.id);
  const sub = activeSubscription(req.user.id);
  const cards = activeGoldCards(req.user.id);
  res.json({
    wallet: { balance: w.balance, earned: w.earned_total, purchased: w.purchased_total, spent: w.spent_total },
    subscription: sub ? { planId: sub.plan_id, status: sub.status, currentPeriodEnd: sub.current_period_end } : null,
    goldCard: cards[0] ? { expiresAt: cards[0].expires_at, startsAt: cards[0].starts_at, remainingMs: cards[0].expires_at - now() } : null,
  });
}));

r.get('/wallet', requireUser, asyncHandler((req, res) => {
  const w = getWallet(req.user.id);
  res.json({
    balance: w.balance, earned: w.earned_total, purchased: w.purchased_total, spent: w.spent_total,
    transactions: listTransactions(req.user.id, 100).map((t) => ({
      id: t.id, type: t.type, direction: t.direction, amount: t.amount, balanceAfter: t.balance_after,
      status: t.status, note: t.note, createdAt: t.created_at,
    })),
  });
}));

r.get('/notifications', requireUser, asyncHandler((req, res) => {
  const rows = db.prepare('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 100').all(req.user.id);
  res.json({ items: rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, read: !!n.read_at, createdAt: n.created_at })) });
}));

r.post('/notifications/read-all', requireUser, asyncHandler((req, res) => {
  db.prepare('UPDATE notifications SET read_at=? WHERE user_id=? AND read_at IS NULL').run(now(), req.user.id);
  res.json({ ok: true });
}));

export default r;
