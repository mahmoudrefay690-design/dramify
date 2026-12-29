import { Link } from 'react-router-dom';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import Hero from '../components/Hero.jsx';
import { Poster, ContinueCard } from '../components/Poster.jsx';
import { PageSkeleton } from '../components/Skeleton.jsx';
import Empty from '../components/Empty.jsx';
import Icon from '../components/Icon.jsx';

export default function Home() {
  const { data, error, loading, reload } = useApi('/home', []);
  const { user } = useAuth();
  if (loading && !data) return <div className="page"><PageSkeleton /></div>;
  if (error) return (
    <div className="page"><Empty title="We couldn't load Home" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Try again</button>} /></div>
  );
  const sections = data?.sections || [];
  const hero = sections.find((s) => s.type === 'hero');
  const rest = sections.filter((s) => s !== hero);
  const greeting = user ? `Hi, ${user.displayName.split(' ')[0]}` : 'Welcome to Dramify';
  return (
    <main className="page">
      <div className="row between" style={{ margin: '4px 0 10px' }}>
        <div>
          <p className="muted small" style={{ margin: 0 }}>{greeting}</p>
          <h1 style={{ margin: '2px 0 0' }}>What are you watching tonight?</h1>
        </div>
      </div>
      {hero && <Hero items={hero.items} />}
      {!user && (
        <div className="card card-gold" style={{ marginTop: 18 }}>
          <div className="between">
            <div>
              <strong>Unlock more with Dramify</strong>
              <p className="small muted" style={{ margin: '4px 0 0' }}>Get Premium, or spin the Golden Wheel for a Gold Card.</p>
            </div>
            <Link to="/register" className="btn btn-gold btn-sm">Join free</Link>
          </div>
        </div>
      )}
      {rest.length === 0 && <div style={{ marginTop: 20 }}><Empty title="Nothing here yet" text="Content will appear here as soon as it's published." /></div>}
      {rest.map((sec) => (
        <section key={sec.id} className="section" aria-labelledby={`s-${sec.id}`}>
          <div className="section-head">
            <h2 id={`s-${sec.id}`}>{sec.title}</h2>
            {sec.kind === 'premium' && <span className="chip chip-gold"><Icon name="lock" size={12} /> Premium</span>}
          </div>
          <div className="hscroll">
            {sec.type === 'continue'
              ? sec.items.map((it) => <ContinueCard key={it.episodeId} item={it} />)
              : sec.items.map((s) => <Poster key={s.id} series={s} />)}
          </div>
        </section>
      ))}
      <section className="section">
        <div className="card" style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
          <Icon name="wheel" size={34} />
          <div style={{ flex: 1 }}>
            <strong>Golden Wheel</strong>
            <p className="small muted" style={{ margin: '2px 0 0' }}>Spin up to 5 times per week for a chance at a 7-day Gold Card.</p>
          </div>
          <Link to="/wheel" className="btn btn-gold btn-sm">Spin</Link>
        </div>
      </section>
    </main>
  );
}
