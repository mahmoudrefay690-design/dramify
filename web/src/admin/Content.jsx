import { useState } from 'react';
import { Link, useNavigate, useParams, Routes, Route } from 'react-router-dom';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import { useAction, ActionError, Field } from './adminUi.jsx';
import Empty from '../components/Empty.jsx';

export default function Content() {
  return (
    <Routes>
      <Route index element={<SeriesList />} />
      <Route path="new" element={<SeriesEditor />} />
      <Route path=":id" element={<SeriesEditor />} />
    </Routes>
  );
}

function SeriesList() {
  const { data, loading, error, reload } = useApi('/admin/series', []);
  const toast = useToast();
  const { run } = useAction();
  const toggle = async (s) => {
    await run(() => api(`/admin/series/${s.id}/publish`, { method: 'POST', body: { publish: s.status !== 'published' } }),
      () => { toast(s.status === 'published' ? 'Unpublished' : 'Published', 'success'); reload(); });
  };
  return (
    <>
      <div className="between"><h1>Content</h1><Link to="new" className="btn btn-gold btn-sm">New series</Link></div>
      {loading && !data && <div className="skeleton" style={{ height: 200 }} />}
      {error && <Empty title="Couldn't load content" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />}
      {data && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th scope="col">Title</th><th scope="col">Status</th><th scope="col">Episodes</th><th scope="col">Views</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {data.items.map((s) => (
                <tr key={s.id}>
                  <td><Link to={s.id} style={{ color: 'var(--gold-2)' }}>{s.title}</Link></td>
                  <td><span className={`chip ${s.status === 'published' ? 'chip-ok' : ''}`}>{s.status}</span></td>
                  <td>{s.episodes}</td>
                  <td>{s.views}</td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => toggle(s)}>{s.status === 'published' ? 'Unpublish' : 'Publish'}</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function SeriesEditor() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const nav = useNavigate();
  const toast = useToast();
  const { data, error: loadError, reload } = useApi(isNew ? '/admin/categories' : `/admin/series/${id}`, [id]);
  const cats = useApi('/admin/categories', []);
  const [form, setForm] = useState(null);
  const { busy, error, run } = useAction();
  const [epForm, setEpForm] = useState({ title: '', durationSec: 90, access: 'premium', dricoinPrice: 20, videoFile: 'videos/sample.mp4' });
  const [epBusy, setEpBusy] = useState(false);

  const s = data?.series;
  const current = form || (s ? {
    title: s.title, synopsis: s.synopsis, language: s.language, contentRating: s.contentRating,
    tags: (s.tags || []).join(', '), cast: (s.cast || []).join(', '), subtitles: (s.subtitles || []).join(', '),
    releaseStatus: s.releaseStatus, isOriginal: s.isOriginal, subscriptionIncluded: s.subscriptionIncluded,
    goldCardEligible: s.goldCardEligible, popularity: s.popularity, posterUrl: s.posterUrl || '', heroUrl: s.heroUrl || '',
    categoryIds: s.categoryIds || [],
  } : { title: '', synopsis: '', language: 'English', contentRating: '16+', tags: '', cast: '', subtitles: 'English', releaseStatus: 'ongoing', isOriginal: false, subscriptionIncluded: true, goldCardEligible: true, popularity: 0, posterUrl: '', heroUrl: '', categoryIds: [] });
  const set = (k, v) => setForm({ ...current, [k]: v });
  const list = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const payload = () => ({
    ...current, tags: list(current.tags), cast: list(current.cast), subtitles: list(current.subtitles),
  });

  const save = () => run(
    () => (isNew ? api('/admin/series', { method: 'POST', body: payload() }) : api(`/admin/series/${id}`, { method: 'PATCH', body: payload() })),
    (r) => { toast('Saved', 'success'); if (isNew) nav(`/admin/content/${r.id}`, { replace: true }); else reload(); },
  );
  const addEpisode = async (e) => {
    e.preventDefault(); setEpBusy(true);
    try {
      await api(`/admin/series/${id}/episodes`, { method: 'POST', body: epForm });
      toast('Episode added as draft', 'success');
      setEpForm({ ...epForm, title: '' });
      reload();
    } catch (ex) { toast(ex.message, 'error'); } finally { setEpBusy(false); }
  };
  const toggleEp = async (ep) => {
    try {
      await api(`/admin/episodes/${ep.id}`, { method: 'PATCH', body: { status: ep.status === 'published' ? 'draft' : 'published' } });
      reload();
    } catch (ex) { toast(ex.message, 'error'); }
  };
  const removeEp = async (ep) => {
    if (!window.confirm(`Delete episode ${ep.number}?`)) return;
    try { await api(`/admin/episodes/${ep.id}`, { method: 'DELETE' }); reload(); } catch (ex) { toast(ex.message, 'error'); }
  };
  const setAccess = async (ep, access) => {
    try {
      await api(`/admin/episodes/${ep.id}`, { method: 'PATCH', body: { access, dricoinPrice: access === 'free' ? 0 : (ep.dricoinPrice || 20) } });
      reload();
    } catch (ex) { toast(ex.message, 'error'); }
  };
  const setPrice = async (ep, dricoinPrice) => {
    try { await api(`/admin/episodes/${ep.id}`, { method: 'PATCH', body: { dricoinPrice: Number(dricoinPrice) } }); reload(); }
    catch (ex) { toast(ex.message, 'error'); }
  };

  if (!isNew && loadError) return <Empty title="Couldn't load this series" text={loadError.message} />;
  if (!isNew && !s) return <div className="skeleton" style={{ height: 200 }} />;

  return (
    <>
      <div className="between"><h1>{isNew ? 'New series' : current.title}</h1><Link to="/admin/content" className="btn btn-ghost btn-sm">← All content</Link></div>
      <ActionError error={error} />
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <div className="card stack">
          <Field label="Title" id="t"><input id="t" className="input" value={current.title} onChange={(e) => set('title', e.target.value)} /></Field>
          <Field label="Synopsis" id="syn"><textarea id="syn" className="textarea" value={current.synopsis} onChange={(e) => set('synopsis', e.target.value)} /></Field>
          <div className="grid-2">
            <Field label="Language" id="lang"><input id="lang" className="input" value={current.language} onChange={(e) => set('language', e.target.value)} /></Field>
            <Field label="Rating" id="rat"><input id="rat" className="input" value={current.contentRating} onChange={(e) => set('contentRating', e.target.value)} /></Field>
          </div>
          <Field label="Tags (comma separated)" id="tags"><input id="tags" className="input" value={current.tags} onChange={(e) => set('tags', e.target.value)} /></Field>
          <Field label="Cast (comma separated)" id="cast"><input id="cast" className="input" value={current.cast} onChange={(e) => set('cast', e.target.value)} /></Field>
          <Field label="Subtitle languages" id="sub"><input id="sub" className="input" value={current.subtitles} onChange={(e) => set('subtitles', e.target.value)} /></Field>
          <Field label="Poster URL (https)" id="poster"><input id="poster" className="input" value={current.posterUrl} onChange={(e) => set('posterUrl', e.target.value)} /></Field>
          <Field label="Hero image URL (https)" id="hero"><input id="hero" className="input" value={current.heroUrl} onChange={(e) => set('heroUrl', e.target.value)} /></Field>
          <Field label="Release status" id="rs"><select id="rs" className="select" value={current.releaseStatus} onChange={(e) => set('releaseStatus', e.target.value)}><option value="ongoing">Ongoing</option><option value="completed">Completed</option></select></Field>
          <label className="row"><input type="checkbox" checked={current.isOriginal} onChange={(e) => set('isOriginal', e.target.checked)} /> Dramify Original</label>
          <label className="row"><input type="checkbox" checked={current.subscriptionIncluded} onChange={(e) => set('subscriptionIncluded', e.target.checked)} /> Covered by Premium subscription</label>
          <label className="row"><input type="checkbox" checked={current.goldCardEligible} onChange={(e) => set('goldCardEligible', e.target.checked)} /> Covered by Gold Card</label>
          <Field label="Popularity (ranking)" id="pop"><input id="pop" type="number" className="input" value={current.popularity} onChange={(e) => set('popularity', Number(e.target.value))} /></Field>
          <button className="btn btn-gold" onClick={save} disabled={busy || !current.title.trim()}>{busy ? 'Saving…' : 'Save series'}</button>
        </div>

        <div className="stack">
          <div className="card">
            <h2>Categories</h2>
            <div className="chips" style={{ marginTop: 10 }}>
              {(cats.data?.items || []).map((c) => {
                const on = current.categoryIds.includes(c.id);
                return (
                  <button key={c.id} type="button" className={`chip ${on ? 'chip-gold' : ''}`} aria-pressed={on}
                    onClick={() => set('categoryIds', on ? current.categoryIds.filter((x) => x !== c.id) : [...current.categoryIds, c.id])}>{c.name}</button>
                );
              })}
            </div>
          </div>

          {!isNew && (
            <div className="card">
              <div className="between"><h2>Episodes</h2><span className="small muted">{s?.episodes?.length || 0} total</span></div>
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table className="table">
                  <thead><tr><th scope="col">#</th><th scope="col">Title</th><th scope="col">Access</th><th scope="col">DRC</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {(data?.episodes || []).map((ep) => (
                      <tr key={ep.id}>
                        <td>{ep.number}</td>
                        <td>{ep.title}</td>
                        <td><select aria-label={`Access for episode ${ep.number}`} className="select" style={{ width: 'auto', minHeight: 32, padding: '4px 8px' }} value={ep.access} onChange={(e) => setAccess(ep, e.target.value)}>
                          <option value="free">Free</option><option value="premium">Premium</option></select></td>
                        <td>{ep.access === 'premium' ? <input aria-label={`Dricoin price for episode ${ep.number}`} type="number" min={0} className="input" style={{ width: 80, minHeight: 32, padding: '4px 8px' }} defaultValue={ep.dricoinPrice} onBlur={(e) => setPrice(ep, e.target.value)} /> : '—'}</td>
                        <td><span className={`chip ${ep.status === 'published' ? 'chip-ok' : ''}`}>{ep.status}</span></td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button className="btn btn-ghost btn-sm" onClick={() => toggleEp(ep)}>{ep.status === 'published' ? 'Hide' : 'Publish'}</button>{' '}
                          <button className="btn btn-danger btn-sm" onClick={() => removeEp(ep)}>Delete</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <form onSubmit={addEpisode} className="stack" style={{ marginTop: 14 }}>
                <div className="grid-2">
                  <Field label="Episode title" id="et"><input id="et" className="input" value={epForm.title} onChange={(e) => setEpForm({ ...epForm, title: e.target.value })} /></Field>
                  <Field label="Duration (sec)" id="ed"><input id="ed" type="number" className="input" value={epForm.durationSec} onChange={(e) => setEpForm({ ...epForm, durationSec: Number(e.target.value) })} /></Field>
                  <Field label="Access" id="ea"><select id="ea" className="select" value={epForm.access} onChange={(e) => setEpForm({ ...epForm, access: e.target.value })}><option value="free">Free</option><option value="premium">Premium</option></select></Field>
                  <Field label="Dricoin price" id="ep"><input id="ep" type="number" min={0} className="input" value={epForm.dricoinPrice} onChange={(e) => setEpForm({ ...epForm, dricoinPrice: Number(e.target.value) })} disabled={epForm.access === 'free'} /></Field>
                </div>
                <Field label="Video file (stored under media/)" id="vf"><input id="vf" className="input" value={epForm.videoFile} onChange={(e) => setEpForm({ ...epForm, videoFile: e.target.value })} /></Field>
                <button className="btn btn-gold btn-sm" disabled={epBusy}>{epBusy ? 'Adding…' : 'Add episode (draft)'}</button>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
