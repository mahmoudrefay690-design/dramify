import crypto from 'node:crypto';
import { db, now } from '../db.js';
import { HttpError, badRequest, notFound } from '../errors.js';
import { getAccess } from './access.js';

const parse = (s, fallback) => { try { return JSON.parse(s ?? JSON.stringify(fallback)); } catch { return fallback; } };

export const slugify = (s) => String(s).toLowerCase().trim()
  .replace(/[^a-z0-9\u0600-\u06FF]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || `item-${Date.now()}`;

/** A series is publicly visible when published and its publish time has passed. */
const PUBLISHED_SERIES = `s.status='published' AND (s.publish_at IS NULL OR s.publish_at<=?)`;
const PUBLISHED_EPISODE = `e.status='published' AND (e.publish_at IS NULL OR e.publish_at<=?)`;

export function formatEpisode(e, access = null) {
  return {
    id: e.id,
    seriesId: e.series_id,
    number: e.number,
    title: e.title,
    durationSec: e.duration_sec,
    thumbUrl: e.thumb_url,
    access: e.access,
    dricoinPrice: e.dricoin_price,
    locked: access ? !access.allowed : undefined,
    unlock: access && !access.allowed ? access : undefined,
    accessReason: access?.reason,
  };
}

export function formatSeries(s, { categories = [], episodeCount = null, freeCount = null } = {}) {
  return {
    id: s.id,
    slug: s.slug,
    title: s.title,
    synopsis: s.synopsis,
    language: s.language,
    subtitles: parse(s.subtitles, []),
    cast: parse(s.cast_list, []),
    contentRating: s.content_rating,
    tags: parse(s.tags, []),
    posterUrl: s.poster_url,
    heroUrl: s.hero_url,
    releaseStatus: s.release_status,
    isOriginal: !!s.is_original,
    subscriptionIncluded: !!s.subscription_included,
    goldCardEligible: !!s.gold_card_eligible,
    popularity: s.popularity,
    views: s.views,
    categories,
    episodeCount,
    freeEpisodeCount: freeCount,
  };
}

function seriesCategories(seriesId, includeHidden = false) {
  return db.prepare(`SELECT c.id, c.slug, c.name FROM series_categories sc JOIN categories c ON c.id=sc.category_id
    WHERE sc.series_id=? ${includeHidden ? '' : 'AND c.hidden=0'} ORDER BY c.position`).all(seriesId);
}

function seriesCounts(seriesId) {
  const row = db.prepare(`SELECT COUNT(*) total, SUM(CASE WHEN access='free' THEN 1 ELSE 0 END) free
    FROM episodes e WHERE series_id=? AND ${PUBLISHED_EPISODE}`).get(seriesId, now());
  return { total: row.total || 0, free: row.free || 0 };
}

export function summarize(row) {
  const counts = seriesCounts(row.id);
  return formatSeries(row, {
    categories: seriesCategories(row.id),
    episodeCount: counts.total,
    freeCount: counts.free,
  });
}

export function listCategories({ includeHidden = false } = {}) {
  return db.prepare(`SELECT * FROM categories ${includeHidden ? '' : 'WHERE hidden=0'} ORDER BY position, name`).all()
    .map((c) => ({ id: c.id, slug: c.slug, name: c.name, position: c.position, hidden: !!c.hidden }));
}

export function getSeriesBySlugOrId(key, { admin = false } = {}) {
  const row = db.prepare('SELECT * FROM series s WHERE (id=? OR slug=?)').get(key, key);
  if (!row) throw notFound('Series not found');
  if (!admin && (row.status !== 'published' || (row.publish_at && row.publish_at > now()))) throw notFound('Series not found');
  return row;
}

export function seriesDetail(key, userId, { admin = false } = {}) {
  const row = getSeriesBySlugOrId(key, { admin });
  const episodes = db.prepare(`SELECT e.* FROM episodes e WHERE series_id=? ${admin ? '' : `AND ${PUBLISHED_EPISODE}`} ORDER BY number`)
    .all(...(admin ? [row.id] : [row.id, now()]));
  const progress = userId ? progressMap(userId, row.id) : {};
  const eps = episodes.map((e) => {
    const access = userId ? getAccess(userId, e) : getAccess(null, e);
    return { ...formatEpisode(e, access), progress: progress[e.id] || null };
  });
  const inWatchlist = userId ? !!db.prepare('SELECT 1 FROM watchlist WHERE user_id=? AND series_id=?').get(userId, row.id) : false;
  const liked = userId ? !!db.prepare('SELECT 1 FROM likes WHERE user_id=? AND series_id=?').get(userId, row.id) : false;
  const totalDuration = episodes.reduce((s, e) => s + (e.duration_sec || 0), 0);
  const similar = similarSeries(row, 8).map((s) => summarize(s));
  return {
    ...formatSeries(row, { categories: seriesCategories(row.id, admin), episodeCount: episodes.length, freeCount: episodes.filter((e) => e.access === 'free').length }),
    totalDurationSec: totalDuration,
    episodes: eps,
    userState: userId ? { inWatchlist, liked, lastEpisodeId: lastWatchedEpisode(userId, row.id) } : null,
    similar,
  };
}

function progressMap(userId, seriesId) {
  const rows = db.prepare('SELECT * FROM watch_progress WHERE user_id=? AND series_id=?').all(userId, seriesId);
  return Object.fromEntries(rows.map((r) => [r.episode_id, { positionSec: r.position_sec, durationSec: r.duration_sec, completed: !!r.completed, updatedAt: r.updated_at }]));
}

function lastWatchedEpisode(userId, seriesId) {
  return db.prepare('SELECT episode_id FROM watch_progress WHERE user_id=? AND series_id=? ORDER BY updated_at DESC LIMIT 1')
    .get(userId, seriesId)?.episode_id || null;
}

function similarSeries(row, limit) {
  const cats = db.prepare('SELECT category_id FROM series_categories WHERE series_id=?').all(row.id).map((c) => c.category_id);
  if (!cats.length) return [];
  const ph = cats.map(() => '?').join(',');
  return db.prepare(`SELECT s.*, COUNT(*) overlap FROM series s JOIN series_categories sc ON sc.series_id=s.id
    WHERE sc.category_id IN (${ph}) AND s.id<>? AND ${PUBLISHED_SERIES}
    GROUP BY s.id ORDER BY overlap DESC, s.popularity DESC LIMIT ?`).all(...cats, row.id, now(), limit);
}

/** Watch progress. Position is clamped to the episode duration and only moves forward for the same episode. */
export function saveProgress(userId, episodeId, { positionSec, durationSec, completed }) {
  const ep = db.prepare(`SELECT e.*, s.status s_status FROM episodes e JOIN series s ON s.id=e.series_id WHERE e.id=?`).get(episodeId);
  if (!ep || ep.status !== 'published') throw notFound('Episode not found');
  const pos = Number(positionSec);
  if (!Number.isFinite(pos) || pos < 0) throw badRequest('Invalid position');
  const duration = Number.isFinite(Number(durationSec)) && Number(durationSec) > 0 ? Number(durationSec) : ep.duration_sec;
  const clamped = Math.min(pos, duration || pos);
  const done = completed || (duration > 0 && clamped >= duration * 0.95) ? 1 : 0;
  // Access is required to watch: a locked episode cannot accrue progress either.
  const access = getAccess(userId, ep);
  if (!access.allowed) throw new HttpError(403, 'EPISODE_LOCKED', 'This episode is locked', access);
  const isNewStart = !db.prepare('SELECT 1 FROM watch_progress WHERE user_id=? AND episode_id=?').get(userId, episodeId);
  db.prepare(`INSERT INTO watch_progress (user_id, episode_id, series_id, position_sec, duration_sec, completed, updated_at)
              VALUES (?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id, episode_id) DO UPDATE SET position_sec=excluded.position_sec,
              duration_sec=excluded.duration_sec, completed=MAX(watch_progress.completed, excluded.completed), updated_at=excluded.updated_at`)
    .run(userId, episodeId, ep.series_id, clamped, duration, done, now());
  // A view is counted once per user per episode, on first progress.
  if (isNewStart) db.prepare('UPDATE series SET views=views+1 WHERE id=?').run(ep.series_id);
  return { episodeId, positionSec: clamped, completed: !!done };
}

export function continueWatching(userId, limit = 12) {
  const rows = db.prepare(`SELECT wp.*, e.number, e.title ep_title, e.duration_sec, s.slug, s.title s_title, s.poster_url, s.id sid
    FROM watch_progress wp JOIN episodes e ON e.id=wp.episode_id JOIN series s ON s.id=wp.series_id
    WHERE wp.user_id=? AND wp.completed=0 AND ${PUBLISHED_SERIES}
    ORDER BY wp.updated_at DESC LIMIT ?`).all(userId, now(), limit);
  return rows.map((r) => ({
    seriesId: r.sid, seriesSlug: r.slug, seriesTitle: r.s_title, posterUrl: r.poster_url,
    episodeId: r.episode_id, episodeNumber: r.number, episodeTitle: r.ep_title,
    positionSec: r.position_sec, durationSec: r.duration_sec, updatedAt: r.updated_at,
  }));
}

export function homeSections(userId) {
  const sections = db.prepare('SELECT * FROM home_sections WHERE visible=1 ORDER BY position').all();
  const out = [];
  for (const sec of sections) {
    let items;
    if (sec.kind === 'continue') {
      if (!userId) continue;
      const cw = continueWatching(userId, sec.item_limit);
      if (!cw.length) continue;
      out.push({ id: sec.id, title: sec.title, kind: sec.kind, type: 'continue', items: cw });
      continue;
    }
    const curated = db.prepare(`SELECT s.* FROM home_section_items hi JOIN series s ON s.id=hi.series_id
      WHERE hi.section_id=? AND ${PUBLISHED_SERIES} ORDER BY hi.position LIMIT ?`).all(sec.id, now(), sec.item_limit);
    items = curated.length ? curated : autoSeries(sec.kind, sec.item_limit);
    if (!items.length) continue;
    out.push({ id: sec.id, title: sec.title, kind: sec.kind, type: sec.kind === 'featured' ? 'hero' : 'poster', items: items.map(summarize) });
  }
  return out;
}

const SORTS = {
  trending: 's.views DESC, s.popularity DESC',
  popular: 's.popularity DESC',
  new: 's.created_at DESC',
  recent: 's.created_at DESC',
  most_watched: 's.views DESC',
  originals: 's.is_original DESC, s.popularity DESC',
  completed: 's.popularity DESC',
  featured: 's.popularity DESC',
  recommended: 's.popularity DESC',
  free: 's.popularity DESC',
  premium: 's.popularity DESC',
  short: 's.created_at DESC',
  drama_of_day: 's.popularity DESC',
  curated: 's.popularity DESC',
};

function autoSeries(kind, limit) {
  let where = PUBLISHED_SERIES;
  if (kind === 'completed') where += " AND s.release_status='completed'";
  if (kind === 'originals') where += ' AND s.is_original=1';
  if (kind === 'free') where += " AND EXISTS (SELECT 1 FROM episodes e WHERE e.series_id=s.id AND e.access='free' AND e.status='published')";
  if (kind === 'premium') where += " AND NOT EXISTS (SELECT 1 FROM episodes e WHERE e.series_id=s.id AND e.access='free' AND e.status='published')";
  if (kind === 'drama_of_day') {
    return db.prepare(`SELECT s.* FROM series s WHERE ${where} ORDER BY (s.id || ?) LIMIT 1`).all(now(), new Date().toISOString().slice(0, 10));
  }
  return db.prepare(`SELECT s.* FROM series s WHERE ${where} ORDER BY ${SORTS[kind] || 's.popularity DESC'} LIMIT ?`).all(now(), limit);
}

/** Search across title, synopsis, tags, cast and categories. Filters are validated, never interpolated. */
export function searchSeries({ q = '', language, access, status, sort = 'popularity', userId, limit = 30 }) {
  const params = [now()];
  let where = PUBLISHED_SERIES;
  const term = String(q || '').trim().slice(0, 100);
  if (term) {
    where += ` AND (s.title LIKE ? ESCAPE '\\' OR s.synopsis LIKE ? ESCAPE '\\' OR s.tags LIKE ? ESCAPE '\\' OR s.cast_list LIKE ? ESCAPE '\\'
              OR EXISTS (SELECT 1 FROM series_categories sc JOIN categories c ON c.id=sc.category_id WHERE sc.series_id=s.id AND c.name LIKE ? ESCAPE '\\'))`;
    const like = `%${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    params.push(like, like, like, like, like);
  }
  if (language) { where += ' AND s.language=?'; params.push(String(language).slice(0, 40)); }
  if (status === 'completed' || status === 'ongoing') { where += ' AND s.release_status=?'; params.push(status); }
  if (access === 'free') where += " AND EXISTS (SELECT 1 FROM episodes e WHERE e.series_id=s.id AND e.access='free' AND e.status='published')";
  if (access === 'premium') where += " AND NOT EXISTS (SELECT 1 FROM episodes e WHERE e.series_id=s.id AND e.access='free' AND e.status='published')";
  const orderBy = { popularity: 's.popularity DESC', latest: 's.created_at DESC', recommended: 's.popularity DESC, s.views DESC' }[sort] || 's.popularity DESC';
  const rows = db.prepare(`SELECT s.* FROM series s WHERE ${where} ORDER BY ${orderBy} LIMIT ?`).all(...params, limit);
  if (userId && term) {
    db.prepare('INSERT INTO search_history (id, user_id, query, created_at) VALUES (?, ?, ?, ?)')
      .run(crypto.randomUUID(), userId, term, now());
  }
  return rows.map(summarize);
}

export function searchSuggestions(q) {
  const term = String(q || '').trim().slice(0, 60);
  if (term.length < 1) return [];
  const like = `${term.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return db.prepare(`SELECT title, slug FROM series s WHERE ${PUBLISHED_SERIES} AND title LIKE ? ESCAPE '\\' ORDER BY popularity DESC LIMIT 8`)
    .all(now(), like);
}

export function searchHistory(userId) {
  return db.prepare('SELECT id, query, created_at FROM search_history WHERE user_id=? ORDER BY created_at DESC LIMIT 20').all(userId);
}

export function clearSearchHistory(userId) {
  db.prepare('DELETE FROM search_history WHERE user_id=?').run(userId);
}

export function toggleWatchlist(userId, seriesId, on) {
  getSeriesBySlugOrId(seriesId);
  const row = db.prepare('SELECT id FROM series WHERE id=? OR slug=?').get(seriesId, seriesId);
  if (on) db.prepare('INSERT OR IGNORE INTO watchlist (user_id, series_id, created_at) VALUES (?, ?, ?)').run(userId, row.id, now());
  else db.prepare('DELETE FROM watchlist WHERE user_id=? AND series_id=?').run(userId, row.id);
  return { seriesId: row.id, inWatchlist: !!on };
}

export function watchlist(userId) {
  return db.prepare(`SELECT s.* FROM watchlist w JOIN series s ON s.id=w.series_id WHERE w.user_id=? AND ${PUBLISHED_SERIES}
    ORDER BY w.created_at DESC`).all(userId, now()).map(summarize);
}

export function toggleLike(userId, seriesId, on) {
  const row = getSeriesBySlugOrId(seriesId);
  if (on) db.prepare('INSERT OR IGNORE INTO likes (user_id, series_id, created_at) VALUES (?, ?, ?)').run(userId, row.id, now());
  else db.prepare('DELETE FROM likes WHERE user_id=? AND series_id=?').run(userId, row.id);
  return { seriesId: row.id, liked: !!on };
}

export function reportContent(userId, { seriesId, episodeId, reason }) {
  const text = String(reason || '').trim().slice(0, 500);
  if (text.length < 5) throw badRequest('Please describe the problem (at least 5 characters)');
  const ser = seriesId ? getSeriesBySlugOrId(seriesId) : null;
  db.prepare('INSERT INTO reports (id, user_id, series_id, episode_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(crypto.randomUUID(), userId, ser?.id || null, episodeId || null, text, now());
  return { ok: true };
}

export function recentlyWatchedHistory(userId, limit = 50) {
  return db.prepare(`SELECT wp.*, e.number, e.title ep_title, s.title s_title, s.slug, s.poster_url
    FROM watch_progress wp JOIN episodes e ON e.id=wp.episode_id JOIN series s ON s.id=wp.series_id
    WHERE wp.user_id=? ORDER BY wp.updated_at DESC LIMIT ?`).all(userId, limit).map((r) => ({
    episodeId: r.episode_id, episodeNumber: r.number, episodeTitle: r.ep_title, seriesTitle: r.s_title,
    seriesSlug: r.slug, posterUrl: r.poster_url, positionSec: r.position_sec, durationSec: r.duration_sec,
    completed: !!r.completed, updatedAt: r.updated_at,
  }));
}

