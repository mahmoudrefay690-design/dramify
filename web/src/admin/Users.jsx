import { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import { formatDate, formatDateTime } from '../lib/format.js';
import Empty from '../components/Empty.jsx';

const ROLES = ['user', 'super_admin', 'content_manager', 'support_agent', 'finance_manager', 'marketing_manager'];

export default function Users() {
  const [q, setQ] = useState('');
  const [term, setTerm] = useState('');
  const list = useApi(`/admin/users?q=${encodeURIComponent(term)}`, [term]);
  const [selected, setSelected] = useState(null);
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 250); return () => clearTimeout(t); }, [q]);
  return (
    <>
      <h1>Users</h1>
      <input className="input" type="search" aria-label="Search users" placeholder="Search by email or name" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 14, maxWidth: 360 }} />
      {list.error && <Empty title="Couldn't load users" text={list.error.message} />}
      {list.data && list.data.items.length === 0 && <Empty title="No users found" />}
      {list.data && list.data.items.length > 0 && (
        <div className="table-wrap">
          <table className="table"><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Joined</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{list.data.items.map((u) => (
              <tr key={u.id}>
                <td>{u.display_name}</td><td>{u.email}</td><td>{u.role}</td>
                <td><span className={`chip ${u.status === 'active' ? 'chip-ok' : 'chip-red'}`}>{u.status}</span></td>
                <td>{formatDate(u.created_at)}</td>
                <td><button className="btn btn-ghost btn-sm" onClick={() => setSelected(u.id)}>Open</button></td>
              </tr>
            ))}</tbody></table>
        </div>
      )}
      {selected && <UserDetail id={selected} onClose={() => setSelected(null)} onChanged={list.reload} />}
    </>
  );
}

function UserDetail({ id, onClose, onChanged }) {
  const d = useApi(`/admin/users/${id}`, [id]);
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [days, setDays] = useState(7);
  const act = async (fn, msg) => { try { await fn(); toast(msg, 'success'); d.reload(); onChanged(); } catch (e) { toast(e.message, 'error'); } };
  if (!d.data) return <div className="card" style={{ marginTop: 14 }}>Loading…</div>;
  const u = d.data.user;
  const w = d.data.wallet || {};
  return (
    <div className="card stack" style={{ marginTop: 16 }} role="region" aria-label="User details">
      <div className="between"><h2>{u.displayName}</h2><button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button></div>
      <div className="small muted">{u.email} · joined {formatDateTime(u.createdAt)} · status {d.data.status}</div>
      <div className="grid-3">
        <div className="stat card"><div className="v">{w.balance ?? 0}</div><div className="l">DRC balance</div></div>
        <div className="stat card"><div className="v">{d.data.goldCards.filter((c) => c.status === 'active').length}</div><div className="l">Active Gold Cards</div></div>
        <div className="stat card"><div className="v">{d.data.spins.length}</div><div className="l">Recent spins</div></div>
      </div>
      <div className="field" style={{ margin: 0 }}><label htmlFor="reason">Reason (required for any action)</label>
        <input id="reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} /></div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-ghost btn-sm" disabled={!reason} onClick={() => act(() => api(`/admin/users/${id}/suspend`, { method: 'POST', body: { suspend: d.data.status !== 'suspended', reason } }), d.data.status === 'suspended' ? 'Reactivated' : 'Suspended')}>
          {d.data.status === 'suspended' ? 'Reactivate account' : 'Suspend account'}
        </button>
        <label className="row small">Gold Card days <input type="number" min={1} max={60} className="input" style={{ width: 80, minHeight: 34 }} value={days} onChange={(e) => setDays(Number(e.target.value))} /></label>
        <button className="btn btn-gold btn-sm" disabled={!reason} onClick={() => act(() => api(`/admin/users/${id}/gold-card`, { method: 'POST', body: { days, reason } }), 'Gold Card granted')}>Grant Gold Card</button>
      </div>
      <h2 style={{ fontSize: 15 }}>Recent Dricoin</h2>
      <div className="table-wrap"><table className="table"><tbody>
        {d.data.transactions.slice(0, 10).map((t) => <tr key={t.id}><td>{formatDateTime(t.created_at)}</td><td>{t.type}</td><td>{t.direction === 'credit' ? '+' : '−'}{t.amount}</td><td>{t.balance_after}</td></tr>)}
      </tbody></table></div>
    </div>
  );
}
