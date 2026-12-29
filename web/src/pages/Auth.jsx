import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import { api, ApiError } from '../api/client.js';
import { BrandMark } from '../components/Icon.jsx';
import { useToast } from '../lib/toast.jsx';
import { GoogleSignIn } from '../components/GoogleSignIn.jsx';

const useGoogleClientId = () => {
  const [id, setId] = useState(null);
  useEffect(() => { api('/config').then((c) => setId(c.googleClientId)).catch(() => setId(null)); }, []);
  return id;
};

function AuthFrame({ title, subtitle, children, footer }) {
  return (
    <div className="auth-wrap">
      <div className="auth-hero">
        <div className="brand"><BrandMark /><span className="brand-text">Dram<span>ify</span></span></div>
        <h1 style={{ marginTop: 14 }}>{title}</h1>
        {subtitle && <p className="muted small" style={{ marginTop: -6 }}>{subtitle}</p>}
      </div>
      <div className="card">{children}</div>
      {footer && <div className="stack" style={{ marginTop: 18, textAlign: 'center' }}>{footer}</div>}
    </div>
  );
}

export function Login() {
  const { signIn, setUser } = useAuth();
  const googleId = useGoogleClientId();
  const nav = useNavigate();
  const loc = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      await signIn(email, password);
      nav(loc.state?.from || '/', { replace: true });
    } catch (ex) {
      setErr(ex.code === 'EMAIL_NOT_VERIFIED'
        ? 'Your email isn\'t verified yet. Open the verification link we sent you, then sign in again.'
        : ex.message);
    } finally { setBusy(false); }
  };
  return (
    <AuthFrame title="Welcome back" subtitle="Sign in to continue your story"
      footer={<>
        <Link to="/forgot-password" className="small" style={{ color: 'var(--gold-2)' }}>Forgot password?</Link>
        <span className="small muted">New here? <Link to="/register" style={{ color: 'var(--gold-2)' }}>Create an account</Link></span>
      </>}>
      {googleId && <>
        <GoogleSignIn clientId={googleId}
          onSuccess={(d) => { setUser(d.user); nav(loc.state?.from || '/', { replace: true }); }}
          onError={(m) => setErr(m)} />
        <div className="auth-divider">or</div>
      </>}
      <form onSubmit={submit} noValidate>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="field"><label htmlFor="em">Email</label>
          <input id="em" className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div className="field"><label htmlFor="pw">Password</label>
          <input id="pw" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        <button className="btn btn-gold btn-block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <p className="small muted" style={{ textAlign: 'center', marginTop: 14 }}>
        Demo: viewer@dramify.test / Dramify2026!
      </p>
    </AuthFrame>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [form, setForm] = useState({ displayName: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await register(form);
      if (r.verificationRequired) setSent(true);
      else { toast('Welcome to Dramify', 'success'); nav('/'); }
    } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  if (sent) return (
    <AuthFrame title="Check your email" subtitle="We sent a verification link to finish setting up your account.">
      <p className="small muted">Open the link on this device. In local development the link is listed at <code>/api/dev/outbox</code>.</p>
      <Link to="/login" className="btn btn-gold btn-block" style={{ marginTop: 12 }}>Go to sign in</Link>
    </AuthFrame>
  );
  return (
    <AuthFrame title="Create account" subtitle="Start with free episodes today"
      footer={<span className="small muted">Already a member? <Link to="/login" style={{ color: 'var(--gold-2)' }}>Sign in</Link></span>}>
      <form onSubmit={submit} noValidate>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="field"><label htmlFor="dn">Display name</label>
          <input id="dn" className="input" maxLength={40} value={form.displayName} onChange={set('displayName')} /></div>
        <div className="field"><label htmlFor="em">Email</label>
          <input id="em" className="input" type="email" autoComplete="email" required value={form.email} onChange={set('email')} /></div>
        <div className="field"><label htmlFor="pw">Password</label>
          <input id="pw" className="input" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set('password')} />
          <span className="small muted">At least 8 characters, with a letter and a number.</span></div>
        <button className="btn btn-gold btn-block" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="small muted" style={{ marginTop: 12 }}>By continuing you agree to the <Link to="/legal/terms" style={{ color: 'var(--gold-2)' }}>Terms</Link> and <Link to="/legal/privacy" style={{ color: 'var(--gold-2)' }}>Privacy Policy</Link>.</p>
      </form>
    </AuthFrame>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try { await api('/auth/forgot-password', { method: 'POST', body: { email } }); setDone(true); }
    catch (ex) { setErr(ex.message); }
  };
  return (
    <AuthFrame title="Reset password" subtitle="We'll email you a reset link"
      footer={<Link to="/login" className="small" style={{ color: 'var(--gold-2)' }}>Back to sign in</Link>}>
      {done ? <div className="success" role="status">If an account exists for this email, a reset link has been sent.</div> : (
        <form onSubmit={submit}>
          {err && <div className="error" role="alert">{err}</div>}
          <div className="field"><label htmlFor="em">Email</label>
            <input id="em" className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <button className="btn btn-gold btn-block">Send link</button>
        </form>
      )}
    </AuthFrame>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    try {
      await api('/auth/reset-password', { method: 'POST', body: { token: params.get('token'), password: pw } });
      toast('Password updated. Please sign in.', 'success');
      nav('/login');
    } catch (ex) { setErr(ex.message); }
  };
  return (
    <AuthFrame title="Choose a new password">
      <form onSubmit={submit}>
        {err && <div className="error" role="alert">{err}</div>}
        <div className="field"><label htmlFor="pw">New password</label>
          <input id="pw" className="input" type="password" minLength={8} required value={pw} onChange={(e) => setPw(e.target.value)} /></div>
        <button className="btn btn-gold btn-block">Update password</button>
      </form>
    </AuthFrame>
  );
}

export function VerifyEmail() {
  const [params] = useSearchParams();
  const [state, setState] = useState('working');
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    api('/auth/verify-email', { method: 'POST', body: { token: params.get('token') } })
      .then(() => alive && setState('ok'))
      .catch((ex) => { if (alive) { setErr(ex.message); setState('error'); } });
    return () => { alive = false; };
  }, [params]);
  return (
    <AuthFrame title="Email verification">
      {state === 'working' && <p className="muted">Verifying…</p>}
      {state === 'ok' && <><div className="success">Your email is verified.</div><Link to="/login" className="btn btn-gold btn-block" style={{ marginTop: 12 }}>Sign in</Link></>}
      {state === 'error' && <div className="error" role="alert">{err}</div>}
    </AuthFrame>
  );
}

export { ApiError };
