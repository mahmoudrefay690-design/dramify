import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import Empty from '../components/Empty.jsx';
import { formatDateTime } from '../lib/format.js';

export default function Support() {
  const [status, setStatus] = useState('');
  const tickets = useApi(`/admin/support/tickets${status ? `?status=${status}` : ''}`, [status]);
  const reports = useApi('/admin/reports', []);
  const [open, setOpen] = useState(null);
  const toast = useToast();
  const setReport = async (r, s) => { try { await api(`/admin/reports/${r.id}`, { method: 'PATCH', body: { status: s } }); toast('Report updated', 'success'); reports.reload(); } catch (e) { toast(e.message, 'error'); } };
  return (
    <>
      <h1>Support</h1>
      <div className="tabs" role="group" aria-label="Filter tickets">
        {[['', 'All'], ['open', 'Open'], ['pending', 'Pending'], ['resolved', 'Resolved']].map(([v, l]) => (
          <button key={l} className={status === v ? 'on' : ''} aria-pressed={status === v} onClick={() => setStatus(v)}>{l}</button>
        ))}
      </div>
      {tickets.data?.items.length ? (
        <div className="table-wrap">
          <table className="table"><thead><tr><th scope="col">Subject</th><th scope="col">User</th><th scope="col">Category</th><th scope="col">Status</th><th scope="col">Updated</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{tickets.data.items.map((t) => (
              <tr key={t.id}><td>{t.subject}</td><td>{t.email}</td><td>{t.category}</td><td><span className="chip">{t.status}</span></td><td>{formatDateTime(t.updatedAt)}</td>
                <td><button className="btn btn-ghost btn-sm" onClick={() => setOpen(t.id)}>Open</button></td></tr>
            ))}</tbody></table>
        </div>
      ) : <Empty title="No tickets" />}
      {open && <TicketThread id={open} onClose={() => { setOpen(null); tickets.reload(); }} />}

      <section className="section">
        <div className="section-head"><h2>Content reports</h2></div>
        {reports.data?.items.length ? (
          <div className="table-wrap">
            <table className="table"><thead><tr><th scope="col">Title</th><th scope="col">Reason</th><th scope="col">Reporter</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{reports.data.items.map((r) => (
                <tr key={r.id}><td>{r.series_title || '—'}</td><td>{r.reason}</td><td>{r.email}</td><td><span className="chip">{r.status}</span></td>
                  <td className="row" style={{ gap: 6 }}>
                    <button className="btn btn-ghost btn-sm" onClick={() => setReport(r, 'reviewed')}>Reviewed</button>
                    <button className="btn btn-ghost btn-sm" onClick={() => setReport(r, 'dismissed')}>Dismiss</button>
                  </td></tr>
              ))}</tbody></table>
          </div>
        ) : <Empty title="No content reports" />}
      </section>
    </>
  );
}

function TicketThread({ id, onClose }) {
  const t = useApi(`/admin/support/tickets/${id}`, [id]);
  const [body, setBody] = useState('');
  const [status, setStatus] = useState('pending');
  const toast = useToast();
  const send = async (e) => {
    e.preventDefault();
    try { await api(`/admin/support/tickets/${id}/reply`, { method: 'POST', body: { body, status } }); setBody(''); toast('Reply sent', 'success'); t.reload(); }
    catch (ex) { toast(ex.message, 'error'); }
  };
  if (!t.data) return <div className="card" style={{ marginTop: 14 }}>Loading…</div>;
  return (
    <div className="card stack" style={{ marginTop: 16 }} role="region" aria-label="Ticket">
      <div className="between"><div><h2>{t.data.ticket.subject}</h2><div className="small muted">{t.data.ticket.email} · {t.data.ticket.category}</div></div><button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button></div>
      <div className="stack">{t.data.messages.map((m) => (
        <div key={m.id} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <div className="small muted">{m.role === 'agent' ? 'Support' : 'Customer'} · {formatDateTime(m.createdAt)}</div>
          <div style={{ marginTop: 4, whiteSpace: 'pre-wrap' }}>{m.body}</div>
        </div>
      ))}</div>
      <form onSubmit={send} className="stack">
        <textarea className="textarea" aria-label="Reply" required value={body} onChange={(e) => setBody(e.target.value)} />
        <div className="row"><select className="select" aria-label="Status after reply" value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto' }}>
          <option value="pending">Waiting for customer</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select>
          <button className="btn btn-gold">Send reply</button></div>
      </form>
    </div>
  );
}
