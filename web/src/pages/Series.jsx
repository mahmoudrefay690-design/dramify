import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApi } from '../hooks.js';
import { api, ApiError } from '../api/client.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import { Poster } from '../components/Poster.jsx';
import Icon from '../components/Icon.jsx';
import Empty from '../components/Empty.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';
import { formatDuration } from '../lib/format.js';
import LockedModal from '../components/LockedModal.jsx';
import ReportModal from '../components/ReportModal.jsx';

export default function Series() {
  const { slug } = useParams();
  const nav = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi(`/series/${slug}`, [slug]);
  const [lockFor, setLockFor] = useState(null);
  const [report, setReport] = useState(false);
  if (loading && !data) return <div className="page"><PageSkeleton /></div>;
  if (error) return <div className="page"><Empty title={error instanceof ApiError && error.status === 404 ? 'Title not found' : "Couldn't load this title"} text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} /></div>;
  const s = data.series;
  const state = s.userState || {};
  const firstPlayable = s.episodes.find((e) => !e.locked) || s.episodes[0];
  const resumeEp = state.lastEpisodeId ? s.episodes.find((e) => e.id === state.lastEpisodeId) : null;
  const primary = resumeEp && !resumeEp.progress?.completed ? resumeEp : firstPlayable;
  const primaryLabel = resumeEp && primary === resumeEp ? `Continue EP ${primary.number}` : 'Start watching';

  const requireLogin = () => { nav('/login', { state: { from: `/series/${slug}` } }); };
  const toggle = async (kind) => {
    if (!user) return requireLogin();
    const key = kind === 'watch' ? 'inWatchlist' : 'liked';
    const on = !state[key];
    setData((d) => ({ ...d, series: { ...d.series, userState: { ...d.series.userState, [key]: on } } }));
    try {
      await api(`/series/${s.id}/${kind === 'watch' ? 'watchlist' : 'like'}`, { method: 'POST', body: { on } });
      toast(on ? (kind === 'watch' ? 'Added to watchlist' : 'Liked') : (kind === 'watch' ? 'Removed from watchlist' : 'Like removed'), 'success');
    } catch (e) {
      toast(e.message, 'error');
      reload();
    }
  };
  const share = async () => {
    const url = `${location.origin}/series/${s.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: s.title, url });
      else { await navigator.clipboard.writeText(url); toast('Link copied', 'success'); }
    } catch { /* cancelled */ }
  };

  const openEpisode = (ep) => {
    if (ep.locked) return setLockFor(ep);
    nav(`/watch/${ep.id}`);
  };

  return (
    <main className="page page-wide" style={{ paddingTop: 0 }}>
      <div className="series-hero" aria-hidden="true">
        <div className="hero-img" style={{ backgroundImage: `url(${s.heroUrl || s.posterUrl || ''})` }} />
        <div className="hero-shade" />
      </div>
      <div className="series-head">
        <div className="poster-img" style={{ width: 120 }}>
          {s.posterUrl && <img src={s.posterUrl} alt={`${s.title} poster`} />}
        </div>
        <div className="info">
          <div className="chips" style={{ marginBottom: 6 }}>
            {s.isOriginal && <span className="chip chip-gold">Original</span>}
            {s.releaseStatus === 'completed' ? <span className="chip chip-ok">Completed</span> : <span className="chip">Ongoing</span>}
          </div>
          <h1 style={{ margin: 0, fontSize: 22 }}>{s.title}</h1>
          <p className="small muted" style={{ margin: '4px 0 0' }}>{s.episodeCount} eps · {formatDuration(s.totalDurationSec / Math.max(1, s.episodeCount))} avg · {s.contentRating}</p>
        </div>
      </div>

      <p className="small" style={{ lineHeight: 1.55, color: '#d6d2c9' }}>{s.synopsis}</p>
      <div className="chips" style={{ marginBottom: 14 }}>
        <span className="chip">{s.language}</span>
        {s.subtitles.map((x) => <span key={x} className="chip">Subs: {x}</span>)}
        {s.categories.map((c) => <Link key={c.id} to={`/discover?category=${c.slug}`} className="chip">{c.name}</Link>)}
      </div>

      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-gold" style={{ flex: 1, minWidth: 160 }} onClick={() => primary && openEpisode(primary)} disabled={!primary}>
          <Icon name="play" size={16} filled /> {primaryLabel}
        </button>
        <button className="icon-btn" aria-label={state.inWatchlist ? 'Remove from watchlist' : 'Add to watchlist'} aria-pressed={!!state.inWatchlist} onClick={() => toggle('watch')}>
          <Icon name={state.inWatchlist ? 'check' : 'plus'} />
        </button>
        <button className="icon-btn" aria-label={state.liked ? 'Unlike' : 'Like'} aria-pressed={!!state.liked} onClick={() => toggle('like')}>
          <Icon name="heart" filled={!!state.liked} />
        </button>
        <button className="icon-btn" aria-label="Share" onClick={share}><Icon name="share" /></button>
        <button className="icon-btn" aria-label="Report" onClick={() => (user ? setReport(true) : requireLogin())}><Icon name="flag" /></button>
      </div>

      <section className="section">
        <div className="section-head"><h2>Episodes</h2><span className="small muted">{s.freeEpisodeCount} free</span></div>
        <div className="list">
          {s.episodes.map((ep) => {
            const watched = ep.progress?.completed;
            const pct = ep.progress && ep.durationSec ? Math.min(1, ep.progress.positionSec / ep.durationSec) : (ep.progress?.positionSec && ep.durationSec ? 0 : 0);
            return (
              <button key={ep.id} className="list-item" style={{ textAlign: 'start', color: 'inherit', width: '100%' }} onClick={() => openEpisode(ep)} aria-label={`Episode ${ep.number}, ${ep.title}, ${ep.locked ? 'locked' : 'unlocked'}`}>
                <div className="thumb">
                  {ep.thumbUrl && <img src={ep.thumbUrl} alt="" loading="lazy" />}
                  <div className="play">{ep.locked ? <span className="lock-dot"><Icon name="lock" size={14} /></span> : <Icon name="play" size={18} filled />}</div>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="row" style={{ gap: 6 }}>
                    <strong style={{ fontSize: 14 }}>EP {ep.number}</strong>
                    {ep.access === 'free' ? <span className="chip chip-ok">Free</span> : <span className="badge-premium">PREMIUM</span>}
                    {watched && <span className="chip"><Icon name="check" size={12} /> Watched</span>}
                  </div>
                  <div className="small" style={{ margin: '4px 0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ep.title}</div>
                  <div className="small muted">{formatDuration(ep.durationSec)}{ep.locked && ep.dricoinPrice ? ` · ${ep.dricoinPrice} DRC` : ''}</div>
                  {pct > 0 && <div className="progress-bar" style={{ marginTop: 6 }}><span style={{ width: `${pct * 100}%` }} /></div>}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {s.similar?.length > 0 && (
        <section className="section">
          <div className="section-head"><h2>More like this</h2></div>
          <div className="hscroll">{s.similar.map((x) => <Poster key={x.id} series={x} />)}</div>
        </section>
      )}

      {lockFor && <LockedModal episode={lockFor} series={s} onClose={() => setLockFor(null)} onUnlocked={() => { setLockFor(null); reload(); }} />}
      {report && <ReportModal seriesId={s.id} onClose={() => setReport(false)} />}
    </main>
  );
}
