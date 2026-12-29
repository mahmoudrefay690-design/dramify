import { Link, useNavigate } from 'react-router-dom';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import Icon, { DricoinCoin } from '../components/Icon.jsx';
import { ContinueCard } from '../components/Poster.jsx';
import Empty from '../components/Empty.jsx';
import { formatDate, remaining } from '../lib/format.js';

export default function Profile() {
  const { user, signOut } = useAuth();
  const nav = useNavigate();
  const summary = useApi('/me/summary', [user?.id]);
  const history = useApi('/history', [user?.id]);
  if (!user) return <main className="page"><Empty title="Sign in to see your profile" action={<Link to="/login" className="btn btn-gold">Sign in</Link>} /></main>;
  const s = summary.data || {};
  const gc = s.goldCard ? remaining(s.goldCard.expiresAt) : null;
  const initial = (user.displayName || '?').charAt(0).toUpperCase();
  const logout = async () => { await signOut(); nav('/'); };
  return (
    <main className="page">
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div aria-hidden="true" style={{ width: 62, height: 62, borderRadius: '50%', background: 'var(--gold-grad)', color: '#1a1205', display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 24 }}>
          {user.avatarUrl ? <img src={user.avatarUrl} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} /> : initial}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong style={{ fontSize: 18 }}>{user.displayName}</strong>
          <div className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{user.email}</div>
          <div className="small muted">Member since {formatDate(user.createdAt)}</div>
        </div>
        <Link to="/settings" className="icon-btn" aria-label="Settings"><Icon name="settings" /></Link>
      </div>

      <div className="grid-3" style={{ marginTop: 12 }}>
        <Link to="/dricoin" className="card" style={{ textAlign: 'center', padding: 12 }}>
          <DricoinCoin /><div className="small" style={{ marginTop: 4 }}>{s.wallet?.balance ?? '—'} DRC</div>
        </Link>
        <Link to="/subscription" className="card" style={{ textAlign: 'center', padding: 12 }}>
          <Icon name="star" size={20} /><div className="small" style={{ marginTop: 4 }}>{s.subscription ? 'Premium' : 'Free plan'}</div>
        </Link>
        <Link to="/gold-card" className="card" style={{ textAlign: 'center', padding: 12 }}>
          <Icon name="gold" size={20} /><div className="small" style={{ marginTop: 4 }}>{gc && !gc.expired ? `${gc.days}d left` : 'No Gold Card'}</div>
        </Link>
      </div>

      <section className="section">
        <div className="section-head"><h2>Continue watching</h2></div>
        {history.data?.items?.length ? <div className="hscroll">{history.data.items.slice(0, 10).map((h) => <ContinueCard key={h.episodeId} item={{ ...h, seriesTitle: h.seriesTitle }} />)}</div> : <p className="small muted">Episodes you start will appear here.</p>}
      </section>

      <div className="list" style={{ marginTop: 18 }}>
        {[
          ['/library', 'bookmark', 'My library', 'Watchlist, liked and history'],
          ['/dricoin/packages', 'coin', 'Buy Dricoin', 'Top up your wallet'],
          ['/subscription', 'star', 'Premium plan', 'Manage your subscription'],
          ['/notifications', 'bell', 'Notifications', 'Rewards, new series and more'],
          ['/help', 'ticket', 'Help & support', 'FAQ and tickets'],
          ['/settings', 'settings', 'Settings', 'Account, language, privacy'],
        ].map(([to, icon, title, sub]) => (
          <Link key={to} to={to} className="list-item">
            <Icon name={icon} />
            <div style={{ flex: 1 }}><strong style={{ fontSize: 14 }}>{title}</strong><div className="small muted">{sub}</div></div>
            <Icon name="back" size={16} />
          </Link>
        ))}
        {['super_admin', 'content_manager', 'support_agent', 'finance_manager', 'marketing_manager'].includes(user.role) && (
          <Link to="/admin" className="list-item"><Icon name="shield" /><div style={{ flex: 1 }}><strong style={{ fontSize: 14 }}>Admin dashboard</strong><div className="small muted">Staff only</div></div></Link>
        )}
      </div>
      <button className="btn btn-ghost btn-block" style={{ marginTop: 16 }} onClick={logout}><Icon name="logout" size={18} /> Sign out</button>
    </main>
  );
}

