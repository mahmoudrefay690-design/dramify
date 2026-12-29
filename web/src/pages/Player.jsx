import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api } from '../api/client.js';
import Icon from '../components/Icon.jsx';
import { formatDuration } from '../lib/format.js';
import LockedModal from '../components/LockedModal.jsx';

const SAVE_EVERY_MS = 5000;

export default function Player() {
  const { episodeId } = useParams();
  const nav = useNavigate();
  const videoRef = useRef(null);
  const [info, setInfo] = useState(null);       // playback payload
  const [series, setSeries] = useState(null);   // series detail for episode navigation
  const [error, setError] = useState(null);
  const [locked, setLocked] = useState(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [rate, setRate] = useState(1);
  const [muted, setMuted] = useState(false);
  const [showUI, setShowUI] = useState(true);
  const [ended, setEnded] = useState(false);
  const lastSave = useRef(0);
  const hasPlayed = useRef(false);
  const hideTimer = useRef(null);

  const load = useCallback(async () => {
    hasPlayed.current = false;
    setLoading(true); setError(null); setLocked(null); setEnded(false);
    try {
      const data = await api(`/episodes/${episodeId}/playback`);
      setInfo(data);
      const s = await api(`/series/${data.episode.seriesId}`).catch(() => null);
      if (s) setSeries(s.series);
    } catch (e) {
      if (e.code === 'EPISODE_LOCKED') setLocked({ ...e.details, open: false });
      else setError(e);
    } finally { setLoading(false); }
  }, [episodeId]);

  useEffect(() => { load(); }, [load]);

  // force: bypass the throttle (pause, leave). ended: the video really reached its end.
  const save = useCallback((force = false, ended = false) => {
    const v = videoRef.current;
    if (!v || !info) return;
    // Only save after the user has actually played. Merely opening an episode must not
    // overwrite the saved position with the initial 0 (or the not-yet-resumed value).
    if (!hasPlayed.current && !ended) return;
    const now = Date.now();
    if (!force && now - lastSave.current < SAVE_EVERY_MS) return;
    lastSave.current = now;
    api(`/episodes/${episodeId}/progress`, {
      method: 'POST',
      body: { positionSec: v.currentTime, durationSec: v.duration || info.episode.durationSec, completed: ended },
    }).catch(() => { /* never block playback; the next save retries */ });
  }, [episodeId, info]);

  // Resume from the server-side saved position once metadata is ready.
  const onLoaded = () => {
    const v = videoRef.current;
    if (!v) return;
    setDur(v.duration || 0);
    if (info?.resumeAt && info.resumeAt > 5 && info.resumeAt < v.duration - 5) v.currentTime = info.resumeAt;
    v.playbackRate = rate;
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { v.play().catch(() => setError(new Error('Playback was blocked. Tap play again.'))); } else v.pause();
  };

  const seek = (t) => { const v = videoRef.current; if (v) v.currentTime = t; };
  const skip = (d) => seek(Math.max(0, Math.min(dur, (videoRef.current?.currentTime || 0) + d)));

  const nextEp = series?.episodes?.find((e) => e.number === (info?.episode.number || 0) + 1);
  const prevEp = series?.episodes?.find((e) => e.number === (info?.episode.number || 0) - 1);

  const onEnded = () => {
    setEnded(true);
    save(true, true);
    if (nextEp && !nextEp.locked) setTimeout(() => nav(`/watch/${nextEp.id}`, { replace: true }), 1200);
  };

  // Hide controls after inactivity while playing.
  const bump = useCallback(() => {
    setShowUI(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => { if (videoRef.current && !videoRef.current.paused) setShowUI(false); }, 2600);
  }, []);
  useEffect(() => () => clearTimeout(hideTimer.current), []);

  // Save on leave/background so position is kept.
  useEffect(() => {
    const onHide = () => { if (document.visibilityState === 'hidden') save(true, false); };
    document.addEventListener('visibilitychange', onHide);
    return () => { document.removeEventListener('visibilitychange', onHide); save(true, false); };
  }, [save]);

  // Keyboard controls for accessibility and desktop users.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.key === ' ' || e.key === 'k') { e.preventDefault(); togglePlay(); }
      if (e.key === 'ArrowLeft') skip(-10);
      if (e.key === 'ArrowRight') skip(10);
      if (e.key === 'm') setMuted((m) => !m);
      if (e.key === 'Escape') nav(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => { if (videoRef.current) videoRef.current.muted = muted; }, [muted]);
  useEffect(() => { if (videoRef.current) videoRef.current.playbackRate = rate; }, [rate]);

  if (loading) return <div className="player" role="status" aria-label="Loading episode"><div className="player-center"><div className="skeleton" style={{ width: 64, height: 64, borderRadius: '50%' }} /></div></div>;

  if (locked && !info) {
    return (
      <div className="player" style={{ background: 'var(--bg)' }}>
        <div className="player-ui" style={{ justifyContent: 'center' }}>
          <div className="page" style={{ margin: 'auto' }}>
            <h1>This episode is locked</h1>
            <p className="muted">Unlock it with Dricoin, a subscription or a Gold Card.</p>
            <button className="btn btn-gold btn-block" onClick={() => setLocked({ ...locked, open: true })}>See unlock options</button>
            <button className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => nav(-1)}>Back</button>
          </div>
        </div>
        {locked.open && series && <LockedModal episode={{ id: episodeId, number: 0, title: '', dricoinPrice: locked.dricoinPrice, unlock: locked }} series={series} onClose={() => setLocked({ ...locked, open: false })} onUnlocked={load} />}
      </div>
    );
  }

  if (error) {
    return (
      <div className="player" style={{ background: 'var(--bg)' }}>
        <div className="player-ui" style={{ justifyContent: 'center' }}>
          <div className="page" style={{ margin: 'auto' }} role="alert">
            <h1>Can't play this episode</h1>
            <p className="muted">{error.message}</p>
            <button className="btn btn-gold btn-block" onClick={load}>Retry</button>
            <button className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => nav(-1)}>Back</button>
          </div>
        </div>
      </div>
    );
  }

  const src = info?.media?.url;
  const pct = dur ? (time / dur) * 100 : 0;
  return (
    <div className="player" onMouseMove={bump} onTouchStart={bump} onClick={bump} data-testid="player">
      <video
        ref={videoRef}
        src={src}
        playsInline
        preload="metadata"
        onLoadedMetadata={onLoaded}
        onTimeUpdate={(e) => { setTime(e.currentTarget.currentTime); save(false); }}
        onPlay={() => { hasPlayed.current = true; setPlaying(true); }}
        onPause={() => { setPlaying(false); save(true, false); }}
        onEnded={onEnded}
        onError={() => setError(new Error('This video could not be loaded. Check your connection and try again.'))}
        onClick={togglePlay}
        aria-label={`Episode ${info?.episode.number}: ${info?.episode.title}`}
      >
        {(info?.subtitles || []).map((lang) => <track key={lang} kind="subtitles" srcLang={lang.slice(0, 2).toLowerCase()} label={lang} />)}
      </video>

      <div className="player-ui" style={{ opacity: showUI ? 1 : 0, transition: 'opacity .25s', pointerEvents: showUI ? 'auto' : 'none' }}>
        <div className="player-top">
          <div className="between">
            <button className="icon-btn" aria-label="Back" onClick={() => nav(-1)}><Icon name="back" /></button>
            <div style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
              <div className="small muted" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{series?.title}</div>
              <strong style={{ fontSize: 14 }}>EP {info?.episode.number} · {info?.episode.title}</strong>
            </div>
            <select aria-label="Playback speed" className="select" style={{ width: 'auto', minHeight: 36, padding: '4px 8px' }} value={rate} onChange={(e) => setRate(Number(e.target.value))}>
              {[0.75, 1, 1.25, 1.5, 2].map((r) => <option key={r} value={r}>{r}x</option>)}
            </select>
          </div>
        </div>

        <div className="player-center">
          <div className="row" style={{ gap: 26 }}>
            <button className="icon-btn" style={{ width: 52, height: 52 }} aria-label="Back 10 seconds" onClick={() => skip(-10)}><Icon name="back10" /></button>
            <button className="icon-btn" style={{ width: 74, height: 74, background: 'var(--gold-grad)', color: '#1a1205', border: 0 }} aria-label={playing ? 'Pause' : 'Play'} onClick={togglePlay}>
              <Icon name={playing ? 'pause' : 'play'} size={34} filled />
            </button>
            <button className="icon-btn" style={{ width: 52, height: 52 }} aria-label="Forward 10 seconds" onClick={() => skip(10)}><Icon name="fwd10" /></button>
          </div>
        </div>

        <div className="player-bottom">
          <input className="scrub" type="range" min={0} max={dur || 0} step={0.1} value={time} aria-label="Seek"
            onChange={(e) => seek(Number(e.target.value))} />
          <div className="between small" style={{ marginTop: 6 }}>
            <span>{formatDuration(time)} / {formatDuration(dur)}</span>
            <div className="row" style={{ gap: 8 }}>
              <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label={muted ? 'Unmute' : 'Mute'} onClick={() => setMuted((m) => !m)}><Icon name={muted ? 'mute' : 'sound'} size={18} /></button>
              <button className="icon-btn" style={{ width: 36, height: 36 }} aria-label="Fullscreen" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.querySelector('.player')?.requestFullscreen?.()}><Icon name="expand" size={18} /></button>
            </div>
          </div>
          <div className="row" style={{ marginTop: 10, justifyContent: 'space-between' }}>
            {prevEp ? <Link to={`/watch/${prevEp.id}`} className="btn btn-ghost btn-sm">Prev</Link> : <span />}
            {nextEp && (nextEp.locked
              ? <button className="btn btn-ghost btn-sm" onClick={() => setLocked({ ...nextEp.unlock, dricoinPrice: nextEp.dricoinPrice, open: true, nextFor: nextEp.id })}>EP {nextEp.number} locked</button>
              : <Link to={`/watch/${nextEp.id}`} className="btn btn-gold btn-sm">Next EP {nextEp.number}</Link>)}
          </div>
        </div>
      </div>

      {ended && (
        <div className="player-center" style={{ background: 'rgba(0,0,0,.6)' }} role="status">
          <div className="stack" style={{ textAlign: 'center' }}>
            <strong>Episode complete</strong>
            {nextEp && !nextEp.locked && <span className="small muted">Next episode starting…</span>}
            <button className="btn btn-ghost btn-sm" onClick={() => { videoRef.current.currentTime = 0; videoRef.current.play(); setEnded(false); }}>Replay</button>
          </div>
        </div>
      )}

      {locked?.open && series && (
        <LockedModal
          episode={{ id: locked.nextFor || episodeId, number: nextEp?.number || info?.episode.number, title: nextEp?.title || '', dricoinPrice: locked.dricoinPrice, unlock: locked }}
          series={series}
          onClose={() => setLocked({ ...locked, open: false })}
          onUnlocked={() => { setLocked(null); if (locked.nextFor) nav(`/watch/${locked.nextFor}`, { replace: true }); else load(); }}
        />
      )}
    </div>
  );
}

