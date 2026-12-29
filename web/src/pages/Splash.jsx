import { BrandMark } from '../components/Icon.jsx';

export default function Splash() {
  return (
    <div className="splash" role="status" aria-label="Loading Dramify">
      <div className="stack" style={{ alignItems: 'center', gap: 14 }}>
        <div className="brand" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 36, fontWeight: 800 }}>
          <BrandMark />
          <span className="brand-text">Dram<span>ify</span></span>
        </div>
        <p className="muted small" style={{ letterSpacing: '.2em', textTransform: 'uppercase' }}>Premium short drama</p>
      </div>
    </div>
  );
}
