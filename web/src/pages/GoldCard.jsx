import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import Empty from '../components/Empty.jsx';
import { formatDate, remaining } from '../lib/format.js';

export default function GoldCard() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/rewards/overview', [user?.id]);
  const [now, setNow] = useState(Date.now());
  // Countdown ticks from the server-issued expiry; the server remains the authority on validity.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  if (loading && !data) return <main className="page"><div className="skeleton" style={{ height: 200 }} /></main>;
  if (error) return <main className="page"><Empty title="Gold Card unavailable" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} /></main>;
  const active = data.activeGoldCard;
  const pending = (data.goldCards || []).find((c) => c.status === 'pending');
  const left = active ? remaining(active.expiresAt, now) : null;
  const history = data.goldCards || [];
  const activate = async () => {
    try {
      await api(`/rewards/gold-cards/${pending.id}/activate`, { method: 'POST' });
      toast('Gold Card activated', 'success');
      reload();
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <main className="page">
      <h1>Gold Card</h1>
      <div className={`gold-card ${!active ? 'is-off' : ''}`} role="img" aria-label={active ? 'Active Gold Card' : 'No active Gold Card'}>
        <div className="between">
          <span className="chip" style={{ background: 'rgba(0,0,0,.25)', color: '#fff3b0', border: 0 }}>{active ? 'ACTIVE' : 'INACTIVE'}</span>
          <strong style={{ letterSpacing: '.2em' }}>DRAMIFY</strong>
        </div>
        <h3 style={{ marginTop: 40 }}>Gold Card</h3>
        <div className="small" style={{ marginTop: 6 }}>
          {active ? `Expires ${formatDate(active.expiresAt)}` : 'Win one on the Golden Wheel'}
        </div>
      </div>

      {active && left && (
        <div className="card" style={{ marginTop: 14 }} aria-live="off">
          <div className="between"><strong>Time remaining</strong><span className="chip chip-gold">{left.days}d {left.hours}h {left.minutes}m</span></div>
          <div className="grid-3" style={{ marginTop: 10 }}>
            <div><div className="small muted">Starts</div><strong className="small">{formatDate(active.startsAt)}</strong></div>
            <div><div className="small muted">Ends</div><strong className="small">{formatDate(active.expiresAt)}</strong></div>
            <div><div className="small muted">Length</div><strong className="small">{active.days} days</strong></div>
          </div>
        </div>
      )}

      {pending && (
        <div className="card card-gold" style={{ marginTop: 14 }}>
          <strong>You have a Gold Card ready</strong>
          <p className="small muted" style={{ margin: '4px 0 10px' }}>It starts when you activate it.</p>
          <button className="btn btn-gold btn-block" onClick={activate}>Activate now</button>
        </div>
      )}

      <section className="section">
        <div className="section-head"><h2>Benefits</h2></div>
        <ul className="small" style={{ lineHeight: 1.9, paddingLeft: 18, margin: 0 }}>
          <li>Unlock eligible episodes and series for 7 consecutive days</li>
          <li>No Dricoin is spent on covered content</li>
          <li>The countdown uses trusted server time and the card is the same on every device</li>
          <li>Gold Card is a temporary access right, not permanent ownership</li>
        </ul>
      </section>

      <section className="section">
        <div className="section-head"><h2>History</h2></div>
        {history.length === 0 ? <p className="small muted">No Gold Cards yet.</p> : (
          <div className="list">
            {history.map((c) => (
              <div key={c.id} className="list-item" style={{ justifyContent: 'space-between' }}>
                <div><div>{c.days}-day Gold Card</div><div className="small muted">Source: {c.source}</div></div>
                <span className={`chip ${c.status === 'active' ? 'chip-ok' : ''}`}>{c.status}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="section">
        <div className="section-head"><h2>Terms</h2></div>
        <p className="small muted">Gold Card access covers only eligible content. It is not transferable, has no cash value and expires automatically after the set period. <Link to="/legal/terms" style={{ color: 'var(--gold-2)' }}>Read the full terms</Link>.</p>
      </section>
    </main>
  );
}
