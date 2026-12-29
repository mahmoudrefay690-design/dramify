import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../lib/auth.jsx';
import Overview from './Overview.jsx';
import ContentAdmin from './Content.jsx';
import HomeAdmin from './Home.jsx';
import Categories from './Categories.jsx';
import Wheel from './WheelAdmin.jsx';
import Dricoin from './Dricoin.jsx';
import Billing from './Billing.jsx';
import Users from './Users.jsx';
import Support from './Support.jsx';
import Audit from './Audit.jsx';

// Each entry is shown when the server reports the matching capability in /admin/me.
const NAV = [
  ['', 'Overview', null],
  ['content', 'Content', 'content'],
  ['categories', 'Categories', 'content'],
  ['home', 'Home layout', 'content'],
  ['wheel', 'Golden Wheel', 'wheel'],
  ['dricoin', 'Dricoin', 'dricoin'],
  ['billing', 'Subscriptions', 'subscriptions'],
  ['users', 'Users', 'users'],
  ['support', 'Support', 'support'],
  ['audit', 'Audit log', null],
];

export default function Admin() {
  const { user, signOut } = useAuth();
  const [perms, setPerms] = useState(null);
  const nav = useNavigate();
  useEffect(() => {
    api('/admin/me').then((d) => setPerms(d.permissions)).catch(() => setPerms({}));
  }, []);
  const items = NAV.filter(([, , cap]) => !cap || (perms && perms[cap]));
  return (
    <div className="admin-shell">
      <aside className="admin-nav" aria-label="Admin navigation">
        <Link to="/" className="small muted" style={{ padding: '6px 12px' }}>← Back to app</Link>
        <div className="small muted" style={{ padding: '10px 12px 4px' }}>{user?.displayName} · {user?.role?.replace('_', ' ')}</div>
        {items.map(([to, label]) => (
          <NavLink key={to} to={`/admin/${to}`} end={to === ''} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>
        ))}
        <button className="btn btn-ghost btn-sm" style={{ marginTop: 16 }} onClick={async () => { await signOut(); nav('/login'); }}>Sign out</button>
      </aside>
      <div className="admin-main">
        <Routes>
          <Route index element={<Overview />} />
          <Route path="content/*" element={<ContentAdmin />} />
          <Route path="categories" element={<Categories />} />
          <Route path="home" element={<HomeAdmin />} />
          <Route path="wheel" element={<Wheel />} />
          <Route path="dricoin" element={<Dricoin />} />
          <Route path="billing" element={<Billing />} />
          <Route path="users" element={<Users />} />
          <Route path="support" element={<Support />} />
          <Route path="audit" element={<Audit />} />
          <Route path="*" element={<p>Not found</p>} />
        </Routes>
      </div>
    </div>
  );
}

