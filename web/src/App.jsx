import { Routes, Route, Navigate, Outlet, useLocation, Link } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import { api } from './api/client.js';
import Icon, { BrandMark } from './components/Icon.jsx';
import Splash from './pages/Splash.jsx';
import Onboarding from './pages/Onboarding.jsx';
import { Login, Register, ForgotPassword, ResetPassword, VerifyEmail } from './pages/Auth.jsx';
import Home from './pages/Home.jsx';
import Discover from './pages/Discover.jsx';
import Search from './pages/Search.jsx';
import Series from './pages/Series.jsx';
import Player from './pages/Player.jsx';
import Wallet from './pages/Wallet.jsx';
import Rewards from './pages/Rewards.jsx';
import Wheel from './pages/Wheel.jsx';
import GoldCard from './pages/GoldCard.jsx';
import Profile from './pages/Profile.jsx';
import Settings from './pages/Settings.jsx';
import Plans from './pages/Plans.jsx';
import Packages from './pages/Packages.jsx';
import Library from './pages/Library.jsx';
import Notifications from './pages/Notifications.jsx';
import Help from './pages/Help.jsx';
import { Legal } from './pages/Legal.jsx';
import Admin from './admin/Admin.jsx';
import { useEffect, useState } from 'react';

const FIRST_RUN_KEY = 'dramify.onboarded';

/** Wraps a page: shows it to signed-in users, otherwise sends them to sign in and back. */
function RequireAuth({ children }) {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  return children;
}

/** Guards the admin area: staff roles only. */
function RequireAdmin() {
  const { user, ready } = useAuth();
  if (!ready) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'user') return <div className="page"><h1>Not authorized</h1><p className="muted">Admin access requires a staff role.</p></div>;
  return <Outlet />;
}

function Shell() {
  const loc = useLocation();
  const { user } = useAuth();
  const tabs = [
    { to: '/', label: 'Home', icon: 'home', match: (p) => p === '/' },
    { to: '/discover', label: 'Discover', icon: 'discover', match: (p) => p.startsWith('/discover') || p.startsWith('/search') },
    { to: '/dricoin', label: 'Dricoin', icon: 'coin', match: (p) => p.startsWith('/dricoin') },
    { to: '/rewards', label: 'Rewards', icon: 'gift', match: (p) => p.startsWith('/rewards') || p.startsWith('/wheel') || p.startsWith('/gold-card') },
    { to: '/profile', label: 'Profile', icon: 'user', match: (p) => p.startsWith('/profile') || p.startsWith('/settings') || p.startsWith('/library') || p.startsWith('/help') },
  ];
  return (
    <div className="app">
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Dramify home">
          <BrandMark />
          <span className="brand-text">Dram<span>ify</span></span>
        </Link>
        <div className="top-actions">
          <Link to="/search" className="icon-btn" aria-label="Search"><Icon name="search" /></Link>
          <Link to="/notifications" className="icon-btn" aria-label="Notifications"><Icon name="bell" /></Link>
          {user && <Link to="/dricoin" className="chip chip-gold" aria-label="Dricoin balance"><BalanceChip /></Link>}
        </div>
      </header>
      <Outlet />
      <nav className="bottom-nav" aria-label="Main">
        {tabs.map((t) => {
          const active = t.match(loc.pathname);
          return (
            <Link key={t.to} to={t.to} className={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
              <Icon name={t.icon} filled={active && t.icon === 'coin'} />
              <span>{t.label}</span>
              <span className="nav-dot" aria-hidden="true" />
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function BalanceChip() {
  const [bal, setBal] = useState(null);
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    api('/me/summary').then((s) => alive && setBal(s.wallet.balance)).catch(() => {});
    return () => { alive = false; };
  }, [user]);
  return <><span className="coin">D</span>&nbsp;{bal ?? '—'}</>;
}

function FirstRun({ children }) {
  const [done, setDone] = useState(() => localStorage.getItem(FIRST_RUN_KEY) === '1');
  if (!done) return <Onboarding onDone={() => { localStorage.setItem(FIRST_RUN_KEY, '1'); setDone(true); }} />;
  return children;
}

export default function App() {
  const { ready } = useAuth();
  if (!ready) return <Splash />;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/watch/:episodeId" element={<RequireAuth><Player /></RequireAuth>} />
      <Route path="/legal/:doc" element={<Legal />} />

      <Route path="/admin/*" element={<RequireAdmin />}>
        <Route path="*" element={<Admin />} />
      </Route>

      <Route element={<FirstRun><Shell /></FirstRun>}>
        <Route index element={<Home />} />
        <Route path="discover" element={<Discover />} />
        <Route path="search" element={<Search />} />
        <Route path="series/:slug" element={<Series />} />
        <Route path="dricoin" element={<RequireAuth><Wallet /></RequireAuth>} />
        <Route path="dricoin/packages" element={<RequireAuth><Packages /></RequireAuth>} />
        <Route path="rewards" element={<RequireAuth><Rewards /></RequireAuth>} />
        <Route path="wheel" element={<RequireAuth><Wheel /></RequireAuth>} />
        <Route path="gold-card" element={<RequireAuth><GoldCard /></RequireAuth>} />
        <Route path="profile" element={<RequireAuth><Profile /></RequireAuth>} />
        <Route path="settings" element={<RequireAuth><Settings /></RequireAuth>} />
        <Route path="subscription" element={<RequireAuth><Plans /></RequireAuth>} />
        <Route path="library" element={<RequireAuth><Library /></RequireAuth>} />
        <Route path="notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
        <Route path="help" element={<Help />} />
      </Route>
      <Route path="*" element={<div className="page"><h1>Page not found</h1><Link className="btn" to="/">Go home</Link></div>} />
    </Routes>
  );
}
