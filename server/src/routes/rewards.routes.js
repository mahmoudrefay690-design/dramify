import { Router } from 'express';
import { asyncHandler, requireUser, clientIp } from '../middleware.js';
import { getWheelState, spin, spinHistory, activatePendingGoldCard } from '../services/wheel.js';
import { dailyStatus, claimDaily } from '../services/daily.js';
import { activeGoldCards, expireGoldCards } from '../services/access.js';
import { rateLimit } from '../security.js';
import { db } from '../db.js';
import { badRequest } from '../errors.js';

const r = Router();
const spinLimit = rateLimit({ name: 'spin', windowMs: 60_000, max: 20 });

r.get('/overview', requireUser, asyncHandler((req, res) => {
  expireGoldCards();
  const cards = db.prepare('SELECT * FROM gold_cards WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(req.user.id);
  const running = activeGoldCards(req.user.id);
  res.json({
    wheel: getWheelState(req.user.id),
    daily: dailyStatus(req.user.id),
    goldCards: cards.map(formatCard),
    activeGoldCard: running[0] ? formatCard(running[0]) : null,
    missions: missions(req.user.id),
    spinHistory: spinHistory(req.user.id, 20),
    rewardEvents: db.prepare('SELECT * FROM reward_events WHERE user_id=? ORDER BY created_at DESC LIMIT 30').all(req.user.id)
      .map((e) => ({ id: e.id, kind: e.kind, title: e.title, amount: e.amount, createdAt: e.created_at })),
  });
}));

function formatCard(c) {
  return { id: c.id, status: c.status, source: c.source, days: c.days, startsAt: c.starts_at, expiresAt: c.expires_at, createdAt: c.created_at };
}

/** Daily missions are simple, time-boxed and capped. Reward value comes from admin settings. */
function missions(userId) {
  const week = new Date(Date.now() - 7 * 86400000).getTime();
  const episodesThisWeek = db.prepare('SELECT COUNT(*) c FROM watch_progress WHERE user_id=? AND updated_at>?').get(userId, week).c;
  return [
    { id: 'watch_3', title: 'Watch 3 episodes this week', progress: Math.min(3, episodesThisWeek), target: 3, rewardDricoin: 20, claimed: false },
    { id: 'watch_10', title: 'Watch 10 episodes this week', progress: Math.min(10, episodesThisWeek), target: 10, rewardDricoin: 60, claimed: false },
  ];
}

r.post('/spin', requireUser, spinLimit, asyncHandler((req, res) => {
  const key = req.get('idempotency-key') || req.body?.idempotencyKey;
  if (!key) throw badRequest('Missing Idempotency-Key header');
  const result = spin({ userId: req.user.id, idempotencyKey: String(key), ip: clientIp(req) });
  res.json({ result, wheel: getWheelState(req.user.id) });
}));

r.get('/wheel', requireUser, asyncHandler((req, res) => res.json({ wheel: getWheelState(req.user.id) })));

r.post('/daily/claim', requireUser, asyncHandler((req, res) => res.json(claimDaily(req.user.id))));

r.post('/gold-cards/:id/activate', requireUser, asyncHandler((req, res) => {
  const card = activatePendingGoldCard(req.user.id, req.params.id);
  res.json({ card: formatCard(card) });
}));

export default r;
