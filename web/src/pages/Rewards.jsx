import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import Icon, { DricoinCoin } from '../components/Icon.jsx';
import Empty from '../components/Empty.jsx';
import { formatDateTime, remaining } from '../lib/format.js';

export default function Rewards() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/rewards/overview', [user?.id]);
  const [busy, setBusy] = useState(false);
  if (loading && !data) return <main className="page"><div className="skeleton" style={{ height: 180 }} /></main>;
  if (error) return <main className="page"><Empty title="Rewards unavailable" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} /></main>;
  const d = data;
  const claim = async () => {
    setBusy(true);
    try {
      const r = await api('/rewards/daily/claim', { method: 'POST' });
      toast(`+${r.amount} Dricoin · day ${r.streak}`, 'success');
      reload();
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const card = d.activeGoldCard;
  const left = card ? remaining(card.expiresAt) : null;
  return (
    <main className="page">
      <h1>Rewards</h1>

      <section className="card" aria-labelledby="daily">
        <div className="between">
          <div>
            <h2 id="daily">Daily login bonus</h2>
            <p className="small muted" style={{ margin: '4px 0 0' }}>{d.daily.rules}</p>
          </div>
          <span className="chip chip-gold">Streak {d.daily.streak}</span>
        </div>
        <div className="between" style={{ marginTop: 14 }}>
          <div className="row"><DricoinCoin /> <strong>{d.daily.nextReward} DRC</strong></div>
          <button className="btn btn-gold btn-sm" disabled={busy || d.daily.claimedToday} onClick={claim}>
            {d.daily.claimedToday ? 'Claimed today' : 'Claim'}
          </button>
        </div>
      </section>

      <section className="section" aria-labelledby="wheel-h">
        <div className="section-head"><h2 id="wheel-h">Golden Wheel</h2></div>
        <Link to="/wheel" className="card card-gold" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Icon name="wheel" size={40} />
          <div style={{ flex: 1 }}>
            <strong>{d.wheel.active ? `${d.wheel.remainingSpins} of ${d.wheel.maxSpins} spins left` : 'No active campaign'}</strong>
            <div className="small muted">{d.wheel.active ? 'Resets with your reward cycle' : 'Check back soon'}</div>
          </div>
          <Icon name="back" size={18} />
        </Link>
      </section>

      <section className="section" aria-labelledby="gc-h">
        <div className="section-head"><h2 id="gc-h">Gold Card</h2><Link to="/gold-card" className="more">Details</Link></div>
        {card ? (
          <Link to="/gold-card" className="gold-card" aria-label="Open Gold Card">
            <strong>Dramify Gold Card</strong>
            <div className="small" style={{ marginTop: 6 }}>Active · {left.days}d {left.hours}h left</div>
          </Link>
        ) : <p className="small muted">No active Gold Card. Win one on the Golden Wheel.</p>}
      </section>

      <section className="section" aria-labelledby="missions">
        <div className="section-head"><h2 id="missions">Weekly missions</h2></div>
        <div className="stack">
          {d.missions.map((m) => (
            <div key={m.id} className="list-item" style={{ alignItems: 'center' }}>
              <div style={{ flex: 1 }}>
                <strong style={{ fontSize: 14 }}>{m.title}</strong>
                <div className="progress-bar" style={{ marginTop: 8 }}><span style={{ width: `${(m.progress / m.target) * 100}%` }} /></div>
                <div className="small muted" style={{ marginTop: 4 }}>{m.progress}/{m.target} · reward {m.rewardDricoin} DRC</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="section" aria-labelledby="hist">
        <div className="section-head"><h2 id="hist">Reward history</h2></div>
        {d.rewardEvents.length === 0 ? <Empty title="No rewards yet" text="Claim your daily bonus or spin the wheel to start." /> : (
          <div className="list">
            {d.rewardEvents.map((e) => (
              <div key={e.id} className="list-item" style={{ justifyContent: 'space-between' }}>
                <div><div style={{ fontSize: 14 }}>{e.title}</div><div className="small muted">{formatDateTime(e.createdAt)}</div></div>
                {e.amount > 0 && <strong style={{ color: 'var(--ok)' }}>+{e.amount}</strong>}
              </div>
            ))}
          </div>
        )}
      </section>
      {!user && <p className="small muted">Sign in to claim rewards.</p>}
    </main>
  );
}
