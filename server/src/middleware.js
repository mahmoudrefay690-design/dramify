import { resolveSession } from './services/auth.js';
import { can } from './services/auth.js';
import { HttpError, forbidden } from './errors.js';

export function bearer(req) {
  const h = req.get('authorization') || '';
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1] : null;
}

/** Attaches req.user when a valid session exists. Never fails the request by itself. */
export function loadUser(req, _res, next) {
  const row = resolveSession(bearer(req));
  if (row) {
    req.user = { id: row.id, email: row.email, role: row.role, displayName: row.display_name };
  }
  next();
}

export function requireUser(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'UNAUTHENTICATED', 'Please sign in'));
  next();
}

export function requirePermission(permission) {
  return (req, _res, next) => {
    if (!req.user) return next(new HttpError(401, 'UNAUTHENTICATED', 'Please sign in'));
    if (!can(req.user.role, permission)) return next(forbidden('You do not have permission for this action'));
    next();
  };
}

export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function errorHandler(err, req, res, _next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'Malformed JSON body' } });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Request body too large' } });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
  }
  console.error('[unhandled]', req.method, req.originalUrl, err);
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong. Please try again.' } });
}

export function clientIp(req) {
  return req.ip || req.socket?.remoteAddress || null;
}
