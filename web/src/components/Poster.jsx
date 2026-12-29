import { Link } from 'react-router-dom';
export function Poster({ series, progress }) {
  const slug = series.slug || series.seriesSlug;
  const title = series.title || series.seriesTitle;
  const img = series.posterUrl || series.poster;
  return (
    <Link to={`/series/${slug}`} className="poster" aria-label={`${title}, ${series.episodeCount ?? ''} episodes`}>
      <div className="poster-img">
        {img ? <img src={img} alt="" loading="lazy" /> : <div className="skeleton" style={{ height: '100%' }} />}
        {series.isOriginal && <span className="chip chip-gold overlay-tag">Original</span>}
        {series.freeEpisodeCount > 0 && !series.isOriginal && <span className="chip chip-ok overlay-tag">Free</span>}
        {series.releaseStatus === 'completed' && <span className="chip corner">Completed</span>}
      </div>
      <div className="poster-title">{title}</div>
      {progress != null ? (
        <div className="progress-bar" aria-label={`${Math.round(progress * 100)}% watched`}><span style={{ width: `${Math.round(progress * 100)}%` }} /></div>
      ) : (
        <div className="poster-meta">{series.episodeCount != null ? `${series.episodeCount} eps` : ''} {series.tags?.[0] ? `· ${series.tags[0]}` : ''}</div>
      )}
    </Link>
  );
}

export function ContinueCard({ item }) {
  const pct = item.durationSec ? Math.min(1, item.positionSec / item.durationSec) : 0;
  return (
    <Link to={`/watch/${item.episodeId}`} className="poster" aria-label={`Continue ${item.seriesTitle}, episode ${item.episodeNumber}`}>
      <div className="poster-img">
        {item.posterUrl && <img src={item.posterUrl} alt="" loading="lazy" />}
        <span className="chip corner">EP {item.episodeNumber}</span>
      </div>
      <div className="poster-title">{item.seriesTitle}</div>
      <div className="progress-bar"><span style={{ width: `${Math.round(pct * 100)}%` }} /></div>
    </Link>
  );
}
