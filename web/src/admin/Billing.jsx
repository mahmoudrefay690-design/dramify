import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import Empty from '../components/Empty.jsx';
import { formatDateTime } from '../lib/format.js';

export default function Billing() {
  const plans = useApi('/admin/plans', []);
  const subs = useApi('/admin/subscriptions', []);
  const toast = useToast();
  const toggle = async (p) => {
    try { await api(`/admin/plans/${p.id}`, { method: 'PATCH', body: { active: !p.active } }); toast('Plan updated', 'success'); plans.reload(); }
    catch (e) { toast(e.message, 'error'); }
  };
  return (
    <>
      <h1>Subscriptions</h1>
      <section className="card" aria-labelledby="pl">
        <h2 id="pl">Plans</h2>
        {plans.data?.items.length ? (
          <div className="table-wrap" style={{ marginTop: 10 }}>
            <table className="table"><thead><tr><th scope="col">Plan</th><th scope="col">Price</th><th scope="col">Days</th><th scope="col">Trial</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>{plans.data.items.map((p) => (
                <tr key={p.id}><td>{p.name}</td><td>{(p.price_cents / 100).toFixed(2)} {p.currency}</td><td>{p.duration_days}</td><td>{p.trial_days}</td>
                  <td><span className={`chip ${p.active ? 'chip-ok' : ''}`}>{p.active ? 'Active' : 'Hidden'}</span></td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => toggle(p)}>{p.active ? 'Hide' : 'Show'}</button></td></tr>
              ))}</tbody></table>
          </div>
        ) : <Empty title="No plans" />}
      </section>
      <section className="section">
        <div className="section-head"><h2>Subscriptions</h2></div>
        {subs.data?.items.length ? (
          <div className="table-wrap">
            <table className="table"><thead><tr><th scope="col">User</th><th scope="col">Plan</th><th scope="col">Status</th><th scope="col">Period ends</th><th scope="col">Renewal</th></tr></thead>
              <tbody>{subs.data.items.map((s) => (
                <tr key={s.id}><td>{s.email}</td><td>{s.plan_name}</td><td><span className="chip">{s.status}</span></td><td>{formatDateTime(s.current_period_end)}</td><td>{s.cancel_at_period_end ? 'Off' : 'On'}</td></tr>
              ))}</tbody></table>
          </div>
        ) : <Empty title="No subscriptions yet" />}
      </section>
    </>
  );
}
