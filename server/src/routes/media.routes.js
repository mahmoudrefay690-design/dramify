import { Router } from 'express';
import fs from 'node:fs';
import { verifyMediaRequest, resolveMediaPath } from '../services/media.js';

const r = Router();

// Serves files only with a valid signature (HMAC over file + expiry). Supports HTTP range requests for seeking.
r.get('/:file', (req, res) => {
  const file = req.params.file;
  if (!verifyMediaRequest(file, req.query.exp, req.query.sig)) return res.status(403).json({ error: { code: 'MEDIA_FORBIDDEN', message: 'Media link expired or invalid' } });
  const full = resolveMediaPath(file);
  if (!full) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Media not found' } });
  res.setHeader('Cache-Control', 'private, max-age=0');
  res.sendFile(full, { acceptRanges: true }, (err) => {
    if (err && !res.headersSent) res.status(500).end();
  });
});

export default r;
