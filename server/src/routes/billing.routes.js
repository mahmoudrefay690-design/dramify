import { Router, raw } from 'express';
import { asyncHandler, requireUser } from '../middleware.js';
import * as billing from '../services/billing.js';
import { unlockEpisodeWithDricoin } from '../services/billing.js';
import { getWallet } from '../services/wallet.js';
import { rateLimit } from '../security.js';

const r = Router();

r.get('/plans', asyncHandler((_req, res) => res.json({ plans: billing.listPlans() })));
r.get('/packages', asyncHandler((_req, res) => res.json({ packages: billing.listPackages() })));
r.get('/subscription', requireUser, asyncHandler((req, res) => res.json(billing.subscriptionStatus(req.user.id))));
r.get('/payments', requireUser, asyncHandler((req, res) => res.json({ payments: billing.paymentHistory(req.user.id) })));

r.post('/checkout', requireUser, rateLimit({ name: 'checkout', windowMs: 60_000, max: 10 }), asyncHandler((req, res) => {
  res.status(201).json(billing.createCheckout(req.user.id, { kind: req.body?.kind, itemId: req.body?.itemId }));
}));

r.post('/sandbox/confirm/:ref', requireUser, asyncHandler((req, res) => {
  res.json(billing.sandboxConfirm(req.params.ref, req.user.id));
}));

r.post('/subscription/cancel', requireUser, asyncHandler((req, res) => res.json(billing.cancelSubscription(req.user.id))));
r.post('/restore', requireUser, asyncHandler((req, res) => res.json(billing.restorePurchases(req.user.id))));

r.post('/episodes/:id/unlock', requireUser, rateLimit({ name: 'unlock', windowMs: 60_000, max: 30 }), asyncHandler((req, res) => {
  const result = unlockEpisodeWithDricoin(req.user.id, req.params.id, {
    confirmed: req.body?.confirmed, idempotencyKey: req.get('idempotency-key') || null,
  });
  res.json({ ...result, wallet: getWallet(req.user.id).balance });
}));

/** Provider webhook: raw body is required for signature verification, so this route is mounted before express.json. */
export const webhookRouter = Router();
webhookRouter.post('/payments', raw({ type: 'application/json', limit: '256kb' }), asyncHandler((req, res) => {
  const result = billing.handleWebhook(req.body, req.get('x-signature'));
  res.json({ received: true, ...result });
}));

export default r;
