import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon.jsx';

const SLIDES = [
  { icon: 'film', title: 'Cinematic short dramas', text: 'Binge premium mini-series in vertical episodes, made for your phone.' },
  { icon: 'coin', title: 'Free episodes every day', text: 'Start with free episodes, then unlock more with Dricoin or a subscription.' },
  { icon: 'wheel', title: 'Spin for a Gold Card', text: 'Up to 5 spins per week on the Golden Wheel. Win a 7-day all-access Gold Card.' },
];

export default function Onboarding({ onDone }) {
  const [i, setI] = useState(0);
  const last = i === SLIDES.length - 1;
  const s = SLIDES[i];
  return (
    <div className="app" style={{ justifyContent: 'space-between' }}>
      <div className="row between" style={{ padding: '16px' }}>
        <span className="small muted">Step {i + 1} of {SLIDES.length}</span>
        <button className="btn btn-ghost btn-sm" onClick={onDone}>Skip</button>
      </div>
      <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '0 28px', flex: 1, justifyContent: 'center' }}>
        <div className="card-gold card" style={{ width: 120, height: 120, borderRadius: 32, display: 'grid', placeItems: 'center' }}>
          <Icon name={s.icon} size={56} className="" />
        </div>
        <h1 style={{ marginTop: 18 }}>{s.title}</h1>
        <p className="muted">{s.text}</p>
        <div className="dots">{SLIDES.map((_, n) => <span key={n} className={n === i ? 'on' : ''} />)}</div>
      </div>
      <div style={{ padding: 20 }} className="stack">
        {last ? (
          <>
            <Link to="/register" className="btn btn-gold btn-block" onClick={onDone}>Create free account</Link>
            <Link to="/login" className="btn btn-ghost btn-block" onClick={onDone}>I already have an account</Link>
            <button className="btn btn-ghost btn-block" onClick={onDone}>Explore first</button>
          </>
        ) : (
          <button className="btn btn-gold btn-block" onClick={() => setI(i + 1)}>Next</button>
        )}
      </div>
    </div>
  );
}
