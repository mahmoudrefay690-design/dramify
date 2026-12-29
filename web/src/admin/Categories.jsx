import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import { useAction, ActionError } from './adminUi.jsx';
import Empty from '../components/Empty.jsx';

export default function Categories() {
  const { data, loading, error, reload } = useApi('/admin/categories', []);
  const toast = useToast();
  const { busy, error: err, run } = useAction();
  const [name, setName] = useState('');
  const create = (e) => { e.preventDefault(); run(() => api('/admin/categories', { method: 'POST', body: { name } }), () => { setName(''); toast('Category created', 'success'); reload(); }); };
  const patch = async (c, body, msg) => { try { await api(`/admin/categories/${c.id}`, { method: 'PATCH', body }); toast(msg, 'success'); reload(); } catch (e) { toast(e.message, 'error'); } };
  const move = (c, dir) => {
    const list = [...(data?.items || [])];
    const i = list.findIndex((x) => x.id === c.id);
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const a = list[i], b = list[j];
    Promise.all([
      api(`/admin/categories/${a.id}`, { method: 'PATCH', body: { position: b.position } }),
      api(`/admin/categories/${b.id}`, { method: 'PATCH', body: { position: a.position } }),
    ]).then(reload).catch((e) => toast(e.message, 'error'));
  };
  const remove = async (c) => {
    if (!window.confirm(`Delete category "${c.name}"? Series keep their other categories.`)) return;
    try { await api(`/admin/categories/${c.id}`, { method: 'DELETE' }); toast('Deleted', 'success'); reload(); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <>
      <h1>Categories</h1>
      <form onSubmit={create} className="row" style={{ marginBottom: 14 }}>
        <input className="input" aria-label="New category name" placeholder="New category name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-gold" disabled={busy || !name.trim()}>Add</button>
      </form>
      <ActionError error={err} />
      {loading && !data && <div className="skeleton" style={{ height: 160 }} />}
      {error && <Empty title="Couldn't load categories" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />}
      {data && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th scope="col">Order</th><th scope="col">Name</th><th scope="col">Visible</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {data.items.map((c, i) => (
                <tr key={c.id}>
                  <td className="row" style={{ gap: 4 }}>
                    <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label={`Move ${c.name} up`} onClick={() => move(c, -1)} disabled={i === 0}>↑</button>
                    <button className="icon-btn" style={{ width: 30, height: 30 }} aria-label={`Move ${c.name} down`} onClick={() => move(c, 1)} disabled={i === data.items.length - 1}>↓</button>
                  </td>
                  <td><input aria-label={`Rename ${c.name}`} className="input" style={{ minHeight: 34, padding: '4px 8px' }} defaultValue={c.name} onBlur={(e) => e.target.value !== c.name && patch(c, { name: e.target.value }, 'Renamed')} /></td>
                  <td><button className={`chip ${c.hidden ? '' : 'chip-ok'}`} aria-pressed={!c.hidden} onClick={() => patch(c, { hidden: !c.hidden }, c.hidden ? 'Shown' : 'Hidden')}>{c.hidden ? 'Hidden' : 'Visible'}</button></td>
                  <td><button className="btn btn-danger btn-sm" onClick={() => remove(c)}>Delete</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
