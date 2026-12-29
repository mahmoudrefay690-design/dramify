import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi } from '../hooks.js';
import { Poster } from '../components/Poster.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import Empty from '../components/Empty.jsx';
import Icon from '../components/Icon.jsx';

const SORTS = [['popularity', 'Popular'], ['latest', 'Latest'], ['recommended', 'Recommended']];

export default function Discover() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const access = params.get('access') || '';
  const status = params.get('status') || '';
  const sort = params.get('sort') || 'popularity';
  const language = params.get('language') || '';
  const q = new URLSearchParams();
  if (category) q.set('category', category);
  if (access) q.set('access', access);
  if (status) q.set('status', status);
  if (sort) q.set('sort', sort);
  if (language) q.set('language', language);
  const { data, loading, error, reload } = useApi(`/discover?${q.toString()}`, [q.toString()]);
  const set = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    setParams(next, { replace: true });
  };
  const categories = data?.categories || [];
  const items = data?.items || [];
  const grouped = useMemo(() => categories, [categories]);
  return (
    <main className="page">
      <div className="row between" style={{ marginTop: 4 }}>
        <h1>Discover</h1>
        <Link to="/search" className="icon-btn" aria-label="Search dramas"><Icon name="search" /></Link>
      </div>

      <div className="hscroll" style={{ paddingLeft: 0, margin: '0 -16px', paddingRight: 16 }} role="group" aria-label="Categories">
        <button className={`chip ${!category ? 'chip-gold' : ''}`} onClick={() => set('category', '')}>All</button>
        {grouped.map((c) => (
          <button key={c.id} className={`chip ${category === c.slug ? 'chip-gold' : ''}`} onClick={() => set('category', c.slug)}>{c.name}</button>
        ))}
      </div>

      <div className="tabs" style={{ marginTop: 14 }} role="group" aria-label="Filters">
        {[['', 'All'], ['free', 'Free'], ['premium', 'Premium']].map(([v, l]) => (
          <button key={l} className={access === v ? 'on' : ''} onClick={() => set('access', v)} aria-pressed={access === v}>{l}</button>
        ))}
        {[['', 'Any status'], ['ongoing', 'Ongoing'], ['completed', 'Completed']].map(([v, l]) => (
          <button key={l} className={status === v ? 'on' : ''} onClick={() => set('status', v)} aria-pressed={status === v}>{l}</button>
        ))}
      </div>
      <div className="row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <label className="small muted" htmlFor="sort">Sort</label>
        <select id="sort" className="select" style={{ width: 'auto', minWidth: 160 }} value={sort} onChange={(e) => set('sort', e.target.value)}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <select aria-label="Language" className="select" style={{ width: 'auto' }} value={language} onChange={(e) => set('language', e.target.value)}>
          <option value="">Any language</option>
          <option value="English">English</option>
          <option value="Arabic">Arabic</option>
        </select>
      </div>

      {loading && !data && <ListSkeleton />}
      {error && <Empty title="Couldn't load titles" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />}
      {!loading && !error && items.length === 0 && (
        <Empty title="No matches" text="Try a different category or filter." action={<button className="btn btn-ghost" onClick={() => setParams(new URLSearchParams())}>Clear filters</button>} />
      )}
      <div className="grid-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 14 }}>
        {items.map((s) => <Poster key={s.id} series={s} />)}
      </div>
    </main>
  );
}
