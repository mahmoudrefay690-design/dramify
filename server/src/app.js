import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { loadUser, errorHandler } from './middleware.js';
import { expireGoldCards } from './services/access.js';
import authRoutes from './routes/auth.routes.js';
import contentRoutes from './routes/content.routes.js';
import rewardRoutes from './routes/rewards.routes.js';
import billingRoutes, { webhookRouter } from './routes/billing.routes.js';
import supportRoutes, { adminRouter as supportAdmin, FAQ } from './routes/support.routes.js';
import adminRoutes from './routes/admin.routes.js';
import mediaRoutes from './routes/media.routes.js';
import { db } from './db.js';
import { requireUser, asyncHandler } from './middleware.js';
import { can } from './services/auth.js';
import { HttpError } from './errors.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    // Clickjacking protection without blocking the Workik Preview frame:
    // only this origin and the preview hosts may embed the app.
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self' https://*.daytonaproxy01.net https://*.workik.com");
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  // Webhooks need the raw body for signature checks, so they come before the JSON parser.
  app.use('/api/webhooks', webhookRouter);

  // Accept JSON bodies. An empty body (e.g. a bare POST that declares JSON) is treated as {}.
  app.use(express.json({ limit: '64kb', strict: false }));
  app.use((req, _res, next) => {
    if (req.body === undefined) req.body = {};
    next();
  });
  app.use(loadUser);

  app.get('/api/health', (_req, res) => res.json({ ok: true, time: Date.now(), paymentMode: config.paymentMode }));
  app.get('/api/faq', (_req, res) => res.json({ items: FAQ }));
  app.get('/api/config', (_req, res) => res.json({ googleClientId: config.googleClientId || null }));

  // Development only: lets a tester read verification and reset emails (no mail provider locally).
  if (!config.isProd) {
    app.get('/api/dev/outbox', (_req, res) => {
      res.json({ items: db.prepare('SELECT to_address, subject, body, created_at FROM email_outbox ORDER BY created_at DESC LIMIT 20').all() });
    });
  }

  app.use('/api/auth', authRoutes);
  app.use('/api', contentRoutes);
  app.use('/api/rewards', rewardRoutes);
  app.use('/api/billing', billingRoutes);
  app.use('/api/support', supportRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/admin/support', supportAdmin);
  app.use('/media', mediaRoutes);

  // Any signed-in user may ask; the answer only lists what their role can do.
  app.get('/api/admin/me', requireUser, asyncHandler((req, res) => {
    const r = req.user.role;
    res.json({
      user: req.user,
      permissions: {
        content: can(r, 'content.write'), wheel: can(r, 'wheel.write'), dricoin: can(r, 'dricoin.write'),
        subscriptions: can(r, 'subscriptions.write'), users: can(r, 'users.read'), support: can(r, 'support.read'),
        roles: can(r, 'users.roles'),
      },
    });
  }));

  app.use('/api', (_req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown endpoint' } }));

  // Serve the built web app (SPA) when it exists.
  if (fs.existsSync(config.webDist)) {
    app.use(express.static(config.webDist, { index: false, maxAge: '1h' }));
    app.get(/^(?!\/api|\/media).*/, (_req, res) => res.sendFile(path.join(config.webDist, 'index.html')));
  }

  app.use(errorHandler);

  // Background housekeeping: keep Gold Card status in step with trusted server time.
  setInterval(() => { try { expireGoldCards(); } catch (e) { console.error('expire job', e.message); } }, 60_000).unref();
  return app;
}
