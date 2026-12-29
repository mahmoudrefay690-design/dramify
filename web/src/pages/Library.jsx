import { useState } from 'react';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { Poster, ContinueCard } from '../components/Poster.jsx';
import Empty from '../components/Empty.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';

export default function Library() {
  const { user } = useAuth();
  const [tab, setTab] = useState('watchlist');
  const wl = useApi('/watchlist', [user?.id]);
  const cw = useApi('/continue', [user?.id]);
  const hist = useApi('/history', [user?.id]);
  if (!user) return <main className="page"><Empty title="Sign in to see your library" /></main>;
  const tabs = [['watchlist', 'Watchlist'], ['continue', 'Continue'], ['history', 'History']];
  return (
    <main className="page">
      <h1>My library</h1>
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'watchlist' && (wl.loading && !wl.data ? <ListSkeleton /> : wl.data?.items.length ? (
        <div className="grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 14 }}>{wl.data.items.map((s) => <Poster key={s.id} series={s} />)}</div>
      ) : <Empty title="Your watchlist is empty" text="Tap + on any series to save it here." />)}
      {tab === 'continue' && (cw.loading && !cw.data ? <ListSkeleton /> : cw.data?.items.length ? (
        <div className="grid-2">{cw.data.items.map((i) => <ContinueCard key={i.episodeId} item={i} />)}</div>
      ) : <Empty title="Nothing in progress" text="Episodes you start will show up here." />)}
      {tab === 'history' && (hist.loading && !hist.data ? <ListSkeleton /> : hist.data?.items.length ? (
        <div className="list">{hist.data.items.map((h) => (
          <div key={h.episodeId} className="list-item"><div style={{ flex: 1 }}><strong style={{ fontSize: 14 }}>{h.seriesTitle}</strong><div className="small muted">EP {h.episodeNumber} · {h.completed ? 'Completed' : 'In progress'}</div></div></div>
        ))}</div>
      ) : <Empty title="No history yet" />)}
    </main>
  );
}
