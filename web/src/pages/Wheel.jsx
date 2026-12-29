import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, newKey } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import Icon from '../components/Icon.jsx';
import Empty from '../components/Empty.jsx';
import { Confetti, useSound, playTone } from '../components/WheelFx.jsx';

const SEG_COLORS = ['#e7b75a', '#1f1b13', '#8b5cf6', '#2a2418', '#f7d774', '#3a2a10', '#c4b5fd', '#1a1a22'];

/** Build the SVG wheel. Segments are equal-sized; the server result decides where it stops. */
function WheelSvg({ rewards, rotation }) {
  const n = rewards.length;
  const slice = 360 / n;
  const segs = useMemo(() => rewards.map((r, i) => {
    const a0 = (i * slice - 90) * (Math.PI / 180);
    const a1 = ((i + 1) * slice - 90) * (Math.PI / 180);
    const x0 = 100 + 100 * Math.cos(a0), y0 = 100 + 100 * Math.sin(a0);
    const x1 = 100 + 100 * Math.cos(a1), y1 = 100 + 100 * Math.sin(a1);
    const large = slice > 180 ? 1 : 0;
    const mid = ((i + 0.5) * slice - 90) * (Math.PI / 180);
    const tx = 100 + 62 * Math.cos(mid), ty = 100 + 62 * Math.sin(mid);
    const rot = (i + 0.5) * slice;
    return { d: `M100 100 L${x0} ${y0} A100 100 0 ${large} 1 ${x1} ${y1} Z`, tx, ty, rot, label: r.label, color: SEG_COLORS[i % SEG_COLORS.length] };
  }), [rewards, slice]);
  return (
    <svg className="wheel" viewBox="0 0 200 200" style={{ transform: `rotate(${rotation}deg)` }} role="img" aria-label="Golden Wheel">
      {segs.map((s, i) => (
        <g key={i}>
          <path d={s.d} fill={s.color} stroke="#0b0b0e" strokeWidth="0.8" />
          <text x={s.tx} y={s.ty} fill={s.color === '#e7b75a' || s.color === '#f7d774' ? '#2a1a05' : '#f4f1ea'}
            fontSize="7" fontWeight="700" textAnchor="middle" dominantBaseline="middle"
            transform={`rotate(${s.rot} ${s.tx} ${s.ty})`}>{s.label}</text>
        </g>
      ))}
      <circle cx="100" cy="100" r="99" fill="none" stroke="#e7b75a" strokeWidth="1" />
    </svg>
  );
}

export default function Wheel() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload, setData } = useApi('/rewards/wheel', [user?.id]);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState(null);
  const [confetti, setConfetti] = useState(false);
  const [muted, setMuted] = useSound();
  const wheel = data?.wheel;

  const spin = async () => {
    if (spinning || !wheel?.remainingSpins) return;
    setSpinning(true); setResult(null);
    if (!muted) playTone('tick');
    try {
      const r = await api('/rewards/spin', { method: 'POST', idempotencyKey: newKey() });
      const res = r.result;
      const n = wheel.rewards.length;
      const slice = 360 / n;
      // Land the pointer on the winning slot, plus several full turns for drama.
      const target = 360 * 6 + (360 - (res.slot + 0.5) * slice);
      setRotation((rot) => rot - (rot % 360) + target);
      await new Promise((rs) => setTimeout(rs, 4700));
      setResult(res);
      if (!muted) playTone(res.rewardType === 'try_again' ? 'miss' : 'win');
      setData((d) => ({ ...d, wheel: r.wheel }));
      if (res.rewardType === 'gold_card' || res.rewardType === 'dricoin') {
        setConfetti(true); setTimeout(() => setConfetti(false), 3200);
      }
    } catch (e) {
      toast(e.message, 'error');
      reload();
    } finally { setSpinning(false); }
  };

  if (loading && !data) return <main className="page"><div className="skeleton" style={{ height: 380 }} /></main>;
  if (error) return <main className="page"><Empty title="Wheel unavailable" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} /></main>;
  if (!wheel?.active) return <main className="page"><h1>Golden Wheel</h1><Empty title="No active campaign" text="The Golden Wheel isn't running right now." /></main>;

  const canSpin = user && wheel.remainingSpins > 0 && !spinning;
  const odds = wheel.odds || [];

  return (
    <main className="page" style={{ textAlign: 'center' }}>
      <div className="between" style={{ marginTop: 4 }}>
        <h1 style={{ margin: 0 }}>Golden Wheel</h1>
        <button className="icon-btn" aria-label={muted ? 'Unmute sound' : 'Mute sound'} onClick={() => setMuted((m) => !m)}>
          <Icon name={muted ? 'mute' : 'sound'} />
        </button>
      </div>
      <p className="small muted" style={{ margin: '4px 0 0' }}>{wheel.campaign.name} · {wheel.campaign.resetMode} reset</p>

      <div className="row" style={{ justifyContent: 'center', marginTop: 14, gap: 8 }}>
        <span className="chip chip-gold">Spins left {wheel.remainingSpins}/{wheel.maxSpins}</span>
        {wheel.goldCard && <Link to="/gold-card" className="chip chip-ok">Gold Card active</Link>}
      </div>

      <div className="wheel-wrap" style={{ marginTop: 18 }}>
        <div className="wheel-pointer" aria-hidden="true" />
        <div className={spinning ? 'spin-glow' : ''} style={{ borderRadius: '50%' }}>
          <WheelSvg rewards={wheel.rewards} rotation={rotation} />
        </div>
        <button className="wheel-hub" onClick={spin} disabled={!canSpin} aria-label={canSpin ? 'Spin the wheel' : 'Spin unavailable'}>
          {spinning ? '…' : 'SPIN'}
        </button>
      </div>

      <div style={{ marginTop: 18 }}>
        {!user ? (
          <Link to="/login" state={{ from: '/wheel' }} className="btn btn-gold btn-block">Sign in to spin</Link>
        ) : wheel.remainingSpins === 0 ? (
          <div className="card"><strong>All spins used</strong><p className="small muted" style={{ margin: '4px 0 0' }}>Your spins reset with the next cycle.</p></div>
        ) : (
          <button className="btn btn-gold btn-block" onClick={spin} disabled={!canSpin}>{spinning ? 'Spinning…' : `Spin (${wheel.remainingSpins} left)`}</button>
        )}
      </div>

      {result && (
        <div className="modal-backdrop" role="presentation" onClick={() => setResult(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="res-t" onClick={(e) => e.stopPropagation()} style={{ textAlign: 'center' }}>
            <div className="chip chip-gold" style={{ margin: '0 auto' }}>{result.rewardType === 'try_again' ? 'Not this time' : 'You won!'}</div>
            <h2 id="res-t" style={{ fontSize: 26, marginTop: 12 }}>{result.label}</h2>
            {result.rewardType === 'gold_card' && <p className="small muted">Your 7-day Gold Card is {result.goldCard ? 'issued' : 'pending'}. Open Gold Card to see your countdown.</p>}
            {result.rewardType === 'dricoin' && <p className="small muted">{result.amount} Dricoin has been added to your wallet.</p>}
            {result.rewardType === 'try_again' && <p className="small muted">Better luck on the next spin.</p>}
            <div className="grid-2" style={{ marginTop: 16 }}>
              {result.rewardType === 'gold_card' ? <Link to="/gold-card" className="btn btn-gold">Open Gold Card</Link> : <Link to="/dricoin" className="btn btn-gold">View wallet</Link>}
              {wheel.remainingSpins > 0
                ? <button className="btn btn-ghost" onClick={() => { setResult(null); spin(); }}>Spin again</button>
                : <button className="btn btn-ghost" onClick={() => setResult(null)}>Done</button>}
            </div>
            <p className="small muted" style={{ marginTop: 12 }}>Spins left: {wheel.remainingSpins}</p>
          </div>
        </div>
      )}
      {confetti && <Confetti />}

      <section className="section" style={{ textAlign: 'start' }}>
        <div className="section-head"><h2>Odds</h2></div>
        <div className="list">
          {odds.map((o) => (
            <div key={o.label} className="list-item" style={{ justifyContent: 'space-between', padding: '10px 12px' }}>
              <span>{o.label}</span><strong>{o.percent}%</strong>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>Each spin is decided by the server. A Gold Card is never guaranteed on every spin.</p>
      </section>
    </main>
  );
}
