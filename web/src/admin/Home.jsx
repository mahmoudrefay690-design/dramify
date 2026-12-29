import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import { useAction, ActionError } from './adminUi.jsx';
import Empty from '../components/Empty.jsx';

export default function HomeAdmin() {
  const sections = useApi('/admin/home-sections', []);
  const series = useApi('/admin/series', []);
  const toast = useToast();
  const { busy, error, run } = useAction();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState('curated');
  const [editing, setEditing] = useState(null);
  const items = sections.data?.items || [];
  const all = series.data?.items || [];

  const patch = async (s, body, msg) => { try { await api(`/admin/home-sections/${s.id}`, { method: 'PATCH', body }); toast(msg, 'success'); sections.reload(); } catch (e) { toast(e.message, 'error'); } };
  const move = (s, dir) => {
    const list = [...items];
    const i = list.findIndex((x) => x.id === s.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    Promise.all([
      api(`/admin/home-sections/${list[i].id}`, { method: 'PATCH', body: { position: list[j].position } }),
      api(`/admin/home-sections/${list[j].id}`, { method: 'PATCH', body: { position: list[i].position } }),
    ]).then(sections.reload).catch((e) => toast(e.message, 'error'));
  };
  const create = (e) => { e.preventDefault(); run(() => api('/admin/home-sections', { method: 'POST', body: { title, kind } }), () => { setTitle(''); toast('Section added', 'success'); sections.reload(); }); };
  const saveItems = async (s, ids) => {
    try { await api(`/admin/home-sections/${s.id}`, { method: 'PATCH', body: { seriesIds: ids } }); toast('Section updated', 'success'); setEditing(null); sections.reload(); }
    catch (e) { toast(e.message, 'error'); }
  };

  return (
    <>
      <h1>Home layout</h1>
      <p className="small muted">Choose which rows appear on Home, their order, and which titles they show. Automatic rows pick titles by their rule until you pin specific ones.</p>
      <form onSubmit={create} className="row" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
        <input className="input" aria-label="Section title" placeholder="Section title" value={title} onChange={(e) => setTitle(e.target.value)} style={{ maxWidth: 260 }} />
        <select className="select" aria-label="Section type" value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 'auto' }}>
          {['curated', 'trending', 'popular', 'new', 'originals', 'completed', 'free', 'premium', 'drama_of_day', 'featured'].map((k) => <option key={k} value={k}>{k.replace('_', ' ')}</option>)}
        </select>
        <button className="btn btn-gold" disabled={busy || !title.trim()}>Add section</button>
      </form>
      <ActionError error={error} />
      {sections.loading && !sections.data && <div className="skeleton" style={{ height: 160 }} />}
      {sections.data && items.length === 0 && <Empty title="No sections" />}
      <div className="stack">
        {items.map((s, i) => (
          <div key={s.id} className="card">
            <div className="between" style={{ flexWrap: 'wrap' }}>
              <div><strong>{s.title}</strong> <span className="chip">{s.kind}</span> <span className="small muted">{s.items.length} pinned</span></div>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn btn-ghost btn-sm" aria-label={`Move ${s.title} up`} onClick={() => move(s, -1)} disabled={i === 0}>Up</button>
                <button className="btn btn-ghost btn-sm" aria-label={`Move ${s.title} down`} onClick={() => move(s, 1)} disabled={i === items.length - 1}>Down</button>
                <button className={`chip ${s.visible ? 'chip-ok' : ''}`} aria-pressed={s.visible} onClick={() => patch(s, { visible: !s.visible }, s.visible ? 'Hidden' : 'Shown')}>{s.visible ? 'Shown' : 'Hidden'}</button>
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(editing === s.id ? null : s.id)}>{editing === s.id ? 'Close' : 'Titles'}</button>
                <button className="btn btn-danger btn-sm" onClick={async () => { if (window.confirm('Delete this section?')) { await api(`/admin/home-sections/${s.id}`, { method: 'DELETE' }); sections.reload(); } }}>Delete</button>
              </div>
            </div>
            {editing === s.id && (
              <PinEditor section={s} all={all} onSave={(ids) => saveItems(s, ids)} />
            )}
          </div>
        ))}
      </div>
    </>
  );
}

function PinEditor({ section, all, onSave }) {
  const [ids, setIds] = useState(section.items.map((i) => i.series_id));
  const toggle = (id) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  return (
    <div className="stack" style={{ marginTop: 14 }}>
      <div className="chips">
        {all.map((s) => (
          <button key={s.id} type="button" className={`chip ${ids.includes(s.id) ? 'chip-gold' : ''}`} aria-pressed={ids.includes(s.id)} onClick={() => toggle(s.id)}>{s.title}</button>
        ))}
      </div>
      <div className="row"><button className="btn btn-gold btn-sm" onClick={() => onSave(ids)}>Save titles ({ids.length})</button><span className="small muted">Leave empty to use the automatic rule.</span></div>
    </div>
  );
}
