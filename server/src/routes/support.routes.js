import { Router } from 'express';
import crypto from 'node:crypto';
import { asyncHandler, requireUser, requirePermission, clientIp } from '../middleware.js';
import { db, now, tx } from '../db.js';
import { badRequest, notFound } from '../errors.js';
import { audit } from '../services/audit.js';
import { rateLimit } from '../security.js';

const r = Router();
const CATEGORIES = ['subscription', 'missing_dricoin', 'gold_card', 'playback', 'account', 'content_report', 'general'];

export const FAQ = [
  { q: 'Where is my Dricoin?', a: 'Dricoin appears in your wallet after a purchase is confirmed by the store. If a purchase is missing after 15 minutes, use Restore purchases in Settings, then open a ticket with the order ID.' },
  { q: 'How does the Golden Wheel work?', a: 'You get up to 5 spins per reward cycle (weekly by default). Each spin uses one. Results are decided by our server, and the odds are shown on the wheel screen.' },
  { q: 'How long is a Gold Card?', a: 'A Gold Card gives access to eligible episodes for 7 consecutive days from when it starts. Its countdown uses server time, and it expires automatically.' },
  { q: 'Why is an episode locked?', a: 'Premium episodes need an active subscription, a valid Gold Card, or a Dricoin unlock. The episode screen shows which options apply.' },
  { q: 'Video will not play', a: 'Check your connection, then try again. If it still fails, open a ticket under Playback and include the series and episode number.' },
];

r.get('/faq', asyncHandler((_req, res) => res.json({ items: FAQ })));

r.get('/tickets', requireUser, asyncHandler((req, res) => {
  res.json({ items: db.prepare('SELECT * FROM support_tickets WHERE user_id=? ORDER BY updated_at DESC').all(req.user.id).map(fmt) });
}));

r.post('/tickets', requireUser, rateLimit({ name: 'ticket', windowMs: 60 * 60_000, max: 10 }), asyncHandler((req, res) => {
  const subject = String(req.body?.subject || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 4000);
  const category = CATEGORIES.includes(req.body?.category) ? req.body.category : 'general';
  if (subject.length < 3) throw badRequest('Subject is required');
  if (body.length < 5) throw badRequest('Please describe the issue');
  const id = crypto.randomUUID();
  tx(() => {
    db.prepare('INSERT INTO support_tickets (id, user_id, subject, category, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(id, req.user.id, subject, category, 'open', now(), now());
    db.prepare('INSERT INTO ticket_messages (id, ticket_id, author_id, author_role, body, created_at) VALUES (?,?,?,?,?,?)')
      .run(crypto.randomUUID(), id, req.user.id, 'user', body, now());
  });
  res.status(201).json({ id });
}));

r.get('/tickets/:id', requireUser, asyncHandler((req, res) => {
  const t = db.prepare('SELECT * FROM support_tickets WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!t) throw notFound('Ticket not found');
  res.json({ ticket: fmt(t), messages: messages(t.id) });
}));

r.post('/tickets/:id/messages', requireUser, asyncHandler((req, res) => {
  const t = db.prepare('SELECT * FROM support_tickets WHERE id=? AND user_id=?').get(req.params.id, req.user.id);
  if (!t) throw notFound('Ticket not found');
  const body = String(req.body?.body || '').trim().slice(0, 4000);
  if (!body) throw badRequest('Message is empty');
  db.prepare('INSERT INTO ticket_messages (id, ticket_id, author_id, author_role, body, created_at) VALUES (?,?,?,?,?,?)')
    .run(crypto.randomUUID(), t.id, req.user.id, 'user', body, now());
  db.prepare("UPDATE support_tickets SET status='open', updated_at=? WHERE id=?").run(now(), t.id);
  res.status(201).json({ ok: true });
}));

// Admin side: support agents see all tickets.
export const adminRouter = Router();
adminRouter.get('/tickets', requirePermission('support.read'), asyncHandler((req, res) => {
  const status = req.query.status;
  const rows = status
    ? db.prepare('SELECT t.*, u.email FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.status=? ORDER BY t.updated_at DESC LIMIT 200').all(status)
    : db.prepare('SELECT t.*, u.email FROM support_tickets t JOIN users u ON u.id=t.user_id ORDER BY t.updated_at DESC LIMIT 200').all();
  res.json({ items: rows.map((t) => ({ ...fmt(t), email: t.email })) });
}));

adminRouter.get('/tickets/:id', requirePermission('support.read'), asyncHandler((req, res) => {
  const t = db.prepare('SELECT t.*, u.email FROM support_tickets t JOIN users u ON u.id=t.user_id WHERE t.id=?').get(req.params.id);
  if (!t) throw notFound('Ticket not found');
  res.json({ ticket: { ...fmt(t), email: t.email }, messages: messages(t.id) });
}));

adminRouter.post('/tickets/:id/reply', requirePermission('support.write'), asyncHandler((req, res) => {
  const t = db.prepare('SELECT * FROM support_tickets WHERE id=?').get(req.params.id);
  if (!t) throw notFound('Ticket not found');
  const body = String(req.body?.body || '').trim().slice(0, 4000);
  if (!body) throw badRequest('Reply is empty');
  const status = ['open', 'pending', 'resolved', 'closed'].includes(req.body?.status) ? req.body.status : 'pending';
  tx(() => {
    db.prepare('INSERT INTO ticket_messages (id, ticket_id, author_id, author_role, body, created_at) VALUES (?,?,?,?,?,?)')
      .run(crypto.randomUUID(), t.id, req.user.id, 'agent', body, now());
    db.prepare('UPDATE support_tickets SET status=?, updated_at=? WHERE id=?').run(status, now(), t.id);
  });
  audit({ actorId: req.user.id, action: 'ticket.reply', targetType: 'ticket', targetId: t.id, details: { status }, ip: clientIp(req) });
  res.json({ ok: true });
}));

function fmt(t) {
  return { id: t.id, subject: t.subject, category: t.category, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at };
}
function messages(ticketId) {
  return db.prepare('SELECT id, author_role, body, created_at FROM ticket_messages WHERE ticket_id=? ORDER BY created_at').all(ticketId)
    .map((m) => ({ id: m.id, role: m.author_role, body: m.body, createdAt: m.created_at }));
}

export default r;
