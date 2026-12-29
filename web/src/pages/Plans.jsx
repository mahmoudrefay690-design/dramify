import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { api, newKey } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import Icon from '../components/Icon.jsx';
import { formatMoney, formatDate } from '../lib/format.js';
import Empty from '../components/Empty.jsx';

export default function Plans() {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const plans = useApi('/billing/plans', []);
  const sub = useApi('/billing/subscription', [user?.id]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(null);

  const start = async (plan) => {
    if (!user) return nav('/login', { state: { from: '/subscription' } });
    setBusy(true);
    try {
      const c = await api('/billing/checkout', { method: 'POST', body: { kind: 'subscription', itemId: plan.id }, idempotencyKey: newKey() });
      setPending({ ...c, plan });
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  const confirm = async () => {
    setBusy(true);
    try {
      await api(pending.sandboxConfirmUrl.replace('/api', ''), { method: 'POST' });
      toast('Subscription active', 'success');
      setPending(null);
      sub.reload();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!window.confirm('Stop renewal? You keep access until the current period ends.')) return;
    try {
      const r = await api('/billing/subscription/cancel', { method: 'POST' });
      toast(r.note, 'success');
      sub.reload();
    } catch (e) { toast(e.message, 'error'); }
  };

  const s = sub.data?.subscription;
  return (
    <main className="page">
      <h1>Premium</h1>
      {sub.data?.active && s && (
        <div className="card card-gold" style={{ marginBottom: 16 }}>
          <div className="between"><strong>{s.planName}</strong><span className="chip chip-gold">{s.status}</span></div>
          <p className="small muted" style={{ margin: '6px 0' }}>
            {s.cancelAtPeriodEnd ? 'Renewal is off. Access ends ' : 'Renews on '}{formatDate(s.currentPeriodEnd)}
          </p>
          {!s.cancelAtPeriodEnd && <button className="btn btn-ghost btn-sm" onClick={cancel}>Stop renewal</button>}
        </div>
      )}
      {plans.loading && !plans.data && <div className="skeleton" style={{ height: 220 }} />}
      {plans.error && <Empty title="Plans unavailable" text={plans.error.message} action={<button className="btn btn-gold" onClick={plans.reload}>Retry</button>} />}
      {plans.data?.plans.map((p) => (
        <div key={p.id} className="card card-gold">
          <div className="between"><h2>{p.name}</h2><span className="chip chip-gold">Best value</span></div>
          <div style={{ fontSize: 30, fontWeight: 900, margin: '10px 0 4px' }}>{formatMoney(p.priceCents, p.currency)}<span className="small muted"> / {p.durationDays} days</span></div>
          {p.trialDays > 0 && <p className="small" style={{ color: 'var(--gold-2)' }}>{p.trialDays}-day free trial for new subscribers</p>}
          <ul className="small" style={{ paddingLeft: 18, lineHeight: 1.8 }}>
            {p.benefits.map((b) => <li key={b}><Icon name="check" size={12} /> {b}</li>)}
          </ul>
          <button className="btn btn-gold btn-block" disabled={busy || sub.data?.active} onClick={() => start(p)}>
            {sub.data?.active ? 'You are subscribed' : 'Start subscription'}
          </button>
          <p className="small muted" style={{ marginTop: 10 }}>Renews automatically. Cancel any time in your App Store or Google Play settings, or here.</p>
        </div>
      ))}
      <p className="small muted" style={{ marginTop: 14 }}>
        <Link to="/legal/terms" style={{ color: 'var(--gold-2)' }}>Terms</Link> · <Link to="/legal/refunds" style={{ color: 'var(--gold-2)' }}>Refund policy</Link>
      </p>
      {pending && (
        <div className="modal-backdrop" role="presentation" onClick={() => setPending(null)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <h2>Confirm subscription</h2>
            <p className="small muted">{pending.plan.name}: {formatMoney(pending.amountCents, pending.currency)} every {pending.plan.durationDays} days.</p>
            {pending.mode === 'sandbox' ? (
              <>
                <div className="card card-gold small">Sandbox checkout. No real payment is taken.</div>
                <button className="btn btn-gold btn-block" style={{ marginTop: 12 }} onClick={confirm} disabled={busy}>Complete sandbox payment</button>
              </>
            ) : <p className="small muted">Continue to the secure checkout to complete your purchase.</p>}
            <button className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      )}
    </main>
  );
}
