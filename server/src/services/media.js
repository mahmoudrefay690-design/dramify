import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import { config } from '../config.js';
import { sign, safeEqualHex } from '../security.js';

/** Media is served only via short-lived signed URLs. Raw files are never public. */
export function signMediaUrl(file) {
  const exp = Math.floor(Date.now() / 1000) + config.mediaUrlTtlSec;
  const sig = sign(`${file}|${exp}`, 'media');
  return { url: `/media/${encodeURIComponent(file)}?exp=${exp}&sig=${sig}`, expiresAt: exp * 1000 };
}

export function verifyMediaRequest(file, exp, sig) {
  if (!file || !exp || !sig) return false;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return false;
  return safeEqualHex(sig, sign(`${file}|${exp}`, 'media'));
}

/** Resolve a stored file name to an absolute path inside the media directory (blocks path traversal). */
export function resolveMediaPath(file) {
  const base = path.resolve(config.mediaDir);
  const full = path.resolve(base, file);
  if (!full.startsWith(base + path.sep)) return null;
  return fs.existsSync(full) ? full : null;
}

export const randomFileName = (ext) => `${crypto.randomUUID()}${ext}`;
