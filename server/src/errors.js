export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const notFound = (what = 'Not found') => new HttpError(404, 'NOT_FOUND', what);
export const badRequest = (msg, details) => new HttpError(400, 'BAD_REQUEST', msg, details);
export const forbidden = (msg = 'Forbidden', code = 'FORBIDDEN') => new HttpError(403, code, msg);

/** Accepts epoch milliseconds or an ISO date string. Returns null for empty or invalid input. */
export function toMs(v) {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : null;
}
