import { useState } from 'react';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import { useAction, ActionError } from './adminUi.jsx';
import Empty from '../components/Empty.jsx';
import { formatDateTime } from '../lib/format.js';

export default function Dricoin() {
  const pk = useApi('/admin/dricoin/packages', []);
  const tx = useApi('/admin/dricoin/transactions', []);
  const daily = useApi('/admin/dricoin/settings', []);
  const toast = useToast();
  const [userId, setUserId] = useState('');
  const [amount, setAmount] = useState(0);
  const [reason, setReason] = useState('');
  const { busy, error, run } = useAction();
  const adjust = (e) => {
    e.preventDefault();
    run(() => api(`/admin/users/${userId.trim()}/dricoin-adjust`, { method: 'POST', body: { amount: Number(amount), reason } }),
      () => { toast('Balance adjusted and logged', 'success'); setAmount(0); setReason(''); tx.reload(); });
  };
  const [d, setD] = useState(null);
  const cur = d || daily.data?.daily || { base: 10, step: 5, cap: 50 };
  const saveDaily = async () => {
    try { await api('/admin/dricoin/settings/daily', { method: 'PUT', body: cur }); toast('Daily bonus updated', 'success'); daily.reload(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <>
      <h1>Dricoin</h1>
      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card stack" aria-labelledby="pk">
          <h2 id="pk">Packages</h2>
          {pk.data?.items.length ? pk.data.items.map((p) => (
            <div key={p.id} className="between small"><span>{p.name}: {p.dricoin_amount}{p.bonus_amount ? `+${p.bonus_amount}` : ''} DRC</span><span className={`chip ${p.active ? 'chip-ok' : ''}`}>{(p.price_cents / 100).toFixed(2)} {p.currency}</span></div>
          )) : <Empty title="No packages" />}
        </section>
        <section className="card stack" aria-labelledby="dl">
          <h2 id="dl">Daily login bonus</h2>
          <div className="grid-3">
            <div className="field" style={{ margin: 0 }}><label htmlFor="db">Base</label><input id="db" type="number" min={0} className="input" value={cur.base} onChange={(e) => setD({ ...cur, base: Number(e.target.value) })} /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor="ds">Per day</label><input id="ds" type="number" min={0} className="input" value={cur.step} onChange={(e) => setD({ ...cur, step: Number(e.target.value) })} /></div>
            <div className="field" style={{ margin: 0 }}><label htmlFor="dc">Cap</label><input id="dc" type="number" min={0} className="input" value={cur.cap} onChange={(e) => setD({ ...cur, cap: Number(e.target.value) })} /></div>
          </div>
          <button className="btn btn-gold btn-sm" onClick={saveDaily}>Save daily bonus</button>
        </section>
      </div>

      <section className="card stack" style={{ marginTop: 14 }} aria-labelledby="adj">
        <h2 id="adj">Manual balance adjustment</h2>
        <p className="small muted" style={{ margin: 0 }}>Every adjustment needs a reason and is written to the audit log. Use a positive number to credit, negative to debit.</p>
        <form onSubmit={adjust} className="grid-2" style={{ alignItems: 'end' }}>
          <div className="field" style={{ margin: 0 }}><label htmlFor="uid">User ID</label><input id="uid" className="input" required value={userId} onChange={(e) => setUserId(e.target.value)} /></div>
          <div className="field" style={{ margin: 0 }}><label htmlFor="amt">Amount (DRC)</label><input id="amt" type="number" className="input" required value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          <div className="field" style={{ margin: 0, gridColumn: '1 / -1' }}><label htmlFor="rsn">Reason</label><input id="rsn" className="input" required maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <div><button className="btn btn-gold" disabled={busy}>Apply adjustment</button></div>
        </form>
        <ActionError error={error} />
      </section>

      <section className="section">
        <div className="section-head"><h2>Recent transactions</h2></div>
        {tx.data && (
          <div className="table-wrap">
            <table className="table"><thead><tr><th scope="col">Date</th><th scope="col">User</th><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Balance</th></tr></thead>
              <tbody>{tx.data.items.map((t) => (
                <tr key={t.id}><td>{formatDateTime(t.created_at)}</td><td>{t.email}</td><td>{t.type}</td>
                  <td style={{ color: t.direction === 'credit' ? 'var(--ok)' : '#ff8a8e' }}>{t.direction === 'credit' ? '+' : '−'}{t.amount}</td><td>{t.balance_after}</td></tr>
              ))}</tbody></table>
          </div>
        )}
      </section>
    </>
  );
}
