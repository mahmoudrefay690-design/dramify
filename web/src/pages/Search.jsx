import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../lib/auth.jsx';
import { Poster } from '../components/Poster.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import Empty from '../components/Empty.jsx';
import Icon from '../components/Icon.jsx';
import { useToast } from '../lib/toast.jsx';

export default function Search() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [suggest, setSuggest] = useState([]);
  const [results, setResults] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const { user } = useAuth();
  const toast = useToast();
  const term = params.get('q') || '';

  useEffect(() => {
    if (user) api('/search/history').then((d) => setHistory(d.history)).catch(() => {});
  }, [user, term]);

  useEffect(() => {
    if (!q.trim()) { setSuggest([]); return undefined; }
    const t = setTimeout(() => api(`/search/suggest?q=${encodeURIComponent(q)}`).then((d) => setSuggest(d.suggestions)).catch(() => {}), 200);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (!term) { setResults(null); return undefined; }
    let alive = true;
    setLoading(true);
    api(`/search?q=${encodeURIComponent(term)}`)
      .then((d) => alive && setResults(d.items))
      .catch((e) => alive && toast(e.message, 'error'))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [term, toast]);

  const submit = (e) => { e.preventDefault(); setParams({ q: q.trim() }); };
  const clearHistory = async () => {
    await api('/search/history', { method: 'DELETE' });
    setHistory([]);
    toast('Search history cleared', 'success');
  };

  return (
    <main className="page">
      <form onSubmit={submit} role="search" className="row" style={{ marginTop: 8 }}>
        <input className="input" type="search" placeholder="Titles, actors, genres" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" autoFocus />
        <button className="btn btn-gold">Search</button>
      </form>

      {suggest.length > 0 && !term && (
        <div className="list" style={{ marginTop: 10 }}>
          {suggest.map((s) => (
            <Link key={s.slug} to={`/series/${s.slug}`} className="list-item"><Icon name="search" size={16} /> {s.title}</Link>
          ))}
        </div>
      )}

      {!term && (
        <section className="section">
          <div className="section-head">
            <h2>Recent searches</h2>
            {history.length > 0 && <button className="btn btn-ghost btn-sm" onClick={clearHistory}>Clear</button>}
          </div>
          {history.length === 0 ? <p className="small muted">{user ? 'Your recent searches appear here.' : 'Sign in to keep a search history.'}</p> : (
            <div className="chips">
              {history.map((h) => <button key={h.id} className="chip" onClick={() => { setQ(h.query); setParams({ q: h.query }); }}>{h.query}</button>)}
            </div>
          )}
        </section>
      )}

      {term && (
        <section className="section">
          <div className="section-head"><h2>Results for “{term}”</h2></div>
          {loading && <ListSkeleton />}
          {!loading && results?.length === 0 && <Empty title="No results" text="Try a different title, actor or genre." />}
          {!loading && results?.length > 0 && (
            <div className="grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 14 }}>
              {results.map((s) => <Poster key={s.id} series={s} />)}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
