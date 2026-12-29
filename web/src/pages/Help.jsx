import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import Empty from '../components/Empty.jsx';
import { formatDateTime } from '../lib/format.js';

const CATS = [['general', 'General'], ['missing_dricoin', 'Missing Dricoin'], ['subscription', 'Subscription'], ['gold_card', 'Gold Card'], ['playback', 'Playback problem'], ['account', 'Account'], ['content_report', 'Content report']];

export default function Help() {
  const { user } = useAuth();
  const toast = useToast();
  const faq = useApi('/support/faq', []);
  const tickets = useApi('/support/tickets', [user?.id]);
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState({ category: 'general', subject: '', body: '' });
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      await api('/support/tickets', { method: 'POST', body: form });
      toast('Ticket submitted. We will reply here.', 'success');
      setForm({ category: 'general', subject: '', body: '' });
      tickets.reload();
    } catch (ex) { toast(ex.message, 'error'); } finally { setBusy(false); }
  };
  return (
    <main className="page">
      <h1>Help center</h1>
      <section aria-labelledby="faq-h">
        <h2 id="faq-h">Frequently asked</h2>
        <div className="list" style={{ marginTop: 10 }}>
          {faq.data?.items.map((f, i) => (
            <button key={f.q} className="list-item" style={{ flexDirection: 'column', alignItems: 'stretch', textAlign: 'start', color: 'inherit' }} onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
              <strong style={{ fontSize: 14 }}>{f.q}</strong>
              {open === i && <p className="small muted" style={{ margin: '8px 0 0' }}>{f.a}</p>}
            </button>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="contact-h">
        <h2 id="contact-h">Contact support</h2>
        {!user ? <p className="small muted">Sign in to open a support ticket.</p> : (
          <form onSubmit={submit} className="card stack" style={{ marginTop: 10 }}>
            <div className="field" style={{ margin: 0 }}><label htmlFor="cat">Topic</label>
              <select id="cat" className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor="sub">Subject</label>
              <input id="sub" className="input" required minLength={3} maxLength={120} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor="bd">Describe the issue</label>
              <textarea id="bd" className="textarea" required minLength={5} maxLength={4000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></div>
            <button className="btn btn-gold" disabled={busy}>{busy ? 'Sending…' : 'Submit ticket'}</button>
          </form>
        )}
      </section>

      {user && (
        <section className="section" aria-labelledby="tk-h">
          <h2 id="tk-h">My tickets</h2>
          {tickets.data?.items.length ? (
            <div className="list" style={{ marginTop: 10 }}>
              {tickets.data.items.map((t) => (
                <div key={t.id} className="list-item" style={{ justifyContent: 'space-between' }}>
                  <div><strong style={{ fontSize: 14 }}>{t.subject}</strong><div className="small muted">{formatDateTime(t.updatedAt)}</div></div>
                  <span className={`chip ${t.status === 'resolved' ? 'chip-ok' : ''}`}>{t.status}</span>
                </div>
              ))}
            </div>
          ) : <Empty title="No tickets yet" />}
        </section>
      )}
    </main>
  );
}
