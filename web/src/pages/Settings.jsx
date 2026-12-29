import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import Icon from '../components/Icon.jsx';

const PREF_LABELS = [
  ['new_series', 'New series'], ['promotions', 'Promotions'], ['reward_events', 'Reward events'],
  ['spin_reset', 'Wheel spin resets'], ['subscription_reminder', 'Subscription reminders'],
];
const LANGS = [['en', 'English'], ['ar', 'العربية'], ['es', 'Español'], ['fr', 'Français'], ['de', 'Deutsch'], ['tr', 'Türkçe'], ['hi', 'हिन्दी']];

export default function Settings() {
  const { user, setUser, signOut } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [name, setName] = useState(user?.displayName || '');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [delPw, setDelPw] = useState('');
  const [busy, setBusy] = useState(false);
  if (!user) return <main className="page"><p>Please sign in.</p><Link to="/login" className="btn btn-gold">Sign in</Link></main>;

  const saveProfile = async (patch) => {
    setBusy(true);
    try {
      const r = await api('/auth/profile', { method: 'PATCH', body: patch });
      setUser(r.user);
      toast('Saved', 'success');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const prefs = user.notificationPrefs || {};
  const changePw = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: pw });
      setPw({ currentPassword: '', newPassword: '' });
      toast('Password changed. Other devices were signed out.', 'success');
    } catch (ex) { toast(ex.message, 'error'); } finally { setBusy(false); }
  };
  const remove = async (e) => {
    e.preventDefault();
    if (!window.confirm('Delete your account? This cannot be undone.')) return;
    setBusy(true);
    try {
      await api('/auth/delete-account', { method: 'POST', body: { password: delPw } });
      await signOut();
      nav('/');
      toast('Your account has been deleted', 'success');
    } catch (ex) { toast(ex.message, 'error'); } finally { setBusy(false); }
  };

  return (
    <main className="page">
      <h1>Settings</h1>

      <section className="card stack" aria-labelledby="acc">
        <h2 id="acc">Account</h2>
        <div className="field"><label htmlFor="dn">Display name</label>
          <div className="row"><input id="dn" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-gold btn-sm" disabled={busy || !name.trim()} onClick={() => saveProfile({ displayName: name })}>Save</button></div>
        </div>
        <div className="field"><label htmlFor="lang">Language</label>
          <select id="lang" className="select" value={user.language} onChange={(e) => saveProfile({ language: e.target.value })}>
            {LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </section>

      <section className="card stack" style={{ marginTop: 14 }} aria-labelledby="notif">
        <h2 id="notif">Notifications</h2>
        {PREF_LABELS.map(([k, l]) => (
          <label key={k} className="row between" style={{ cursor: 'pointer' }}>
            <span>{l}</span>
            <input type="checkbox" checked={prefs[k] !== false} onChange={(e) => saveProfile({ notificationPrefs: { ...prefs, [k]: e.target.checked } })} style={{ width: 20, height: 20, accentColor: '#f7d774' }} />
          </label>
        ))}
        <p className="small muted" style={{ margin: 0 }}>Security and billing notices are always sent.</p>
      </section>

      <section className="card stack" style={{ marginTop: 14 }} aria-labelledby="sec">
        <h2 id="sec">Password</h2>
        <form onSubmit={changePw} className="stack">
          <div className="field" style={{ margin: 0 }}><label htmlFor="cp">Current password</label>
            <input id="cp" className="input" type="password" autoComplete="current-password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></div>
          <div className="field" style={{ margin: 0 }}><label htmlFor="np">New password</label>
            <input id="np" className="input" type="password" autoComplete="new-password" minLength={8} required value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></div>
          <button className="btn btn-ghost btn-sm" disabled={busy}>Change password</button>
        </form>
      </section>

      <section className="card stack" style={{ marginTop: 14 }} aria-labelledby="legal">
        <h2 id="legal">Legal & privacy</h2>
        <div className="grid-2">
          <Link to="/legal/privacy" className="btn btn-ghost btn-sm">Privacy policy</Link>
          <Link to="/legal/terms" className="btn btn-ghost btn-sm">Terms</Link>
        </div>
      </section>

      <section className="card stack" style={{ marginTop: 14, borderColor: 'rgba(229,72,77,.35)' }} aria-labelledby="del">
        <h2 id="del">Delete account</h2>
        <p className="small muted" style={{ margin: 0 }}>Your profile and data are removed. Records we must keep by law are retained as described in the privacy policy.</p>
        <form onSubmit={remove} className="stack">
          <input className="input" type="password" aria-label="Confirm with password" placeholder="Enter your password to confirm" required value={delPw} onChange={(e) => setDelPw(e.target.value)} />
          <button className="btn btn-danger btn-block" disabled={busy}><Icon name="close" size={16} /> Delete my account</button>
        </form>
      </section>
    </main>
  );
}
