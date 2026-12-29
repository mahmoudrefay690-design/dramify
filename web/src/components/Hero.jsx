import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export default function Hero({ items = [] }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (items.length < 2) return undefined;
    const t = setInterval(() => setI((n) => (n + 1) % items.length), 6000);
    return () => clearInterval(t);
  }, [items.length]);
  if (!items.length) return null;
  const cur = items[i];
  const free = cur.freeEpisodeCount > 0;
  return (
    <section className="stack" style={{ gap: 0 }} aria-label="Featured">
      <Link to={`/series/${cur.slug}`} className="hero" aria-label={`Open ${cur.title}`}>
        <div className="hero-img" style={{ backgroundImage: `url(${cur.heroUrl || cur.posterUrl || ''})` }} />
        <div className="hero-shade" />
        <div className="hero-body">
          <div className="chips">
            {cur.isOriginal && <span className="chip chip-gold">Dramify Original</span>}
            {free && <span className="chip chip-ok">Free episodes</span>}
            {cur.releaseStatus === 'completed' && <span className="chip">Completed</span>}
          </div>
          <h2 className="hero-title">{cur.title}</h2>
          <p className="hero-desc">{cur.synopsis}</p>
          <div className="row small muted">
            <span>{cur.episodeCount} episodes</span><span>·</span><span>{cur.language}</span><span>·</span><span>{cur.contentRating}</span>
          </div>
          <div className="row">
            <span className="btn btn-gold btn-sm"><Icon name="play" size={16} filled /> Watch now</span>
          </div>
        </div>
      </Link>
      {items.length > 1 && (
        <div className="dots" role="tablist" aria-label="Featured slides">
          {items.map((s, n) => (
            <button key={s.id} type="button" aria-label={`Slide ${n + 1}`} className="dots-btn" onClick={() => setI(n)}>
              <span className={n === i ? 'on' : ''} style={{ display: 'block' }} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
