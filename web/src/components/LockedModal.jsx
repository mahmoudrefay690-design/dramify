import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, newKey } from '../api/client.js';
import { useAuth } from '../lib/auth.jsx';
import { useToast } from '../lib/toast.jsx';
import Icon, { DricoinCoin } from './Icon.jsx';

/** Explains exactly how an episode can be unlocked. Dricoin is only spent after an explicit, separate confirmation. */
export default function LockedModal({ episode, series, onClose, onUnlocked }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState(null);
  const [err, setErr] = useState('');
  const u = episode.unlock || {};

  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    api('/me/summary').then((d) => alive && setBalance(d.wallet.balance)).catch(() => {});
    return () => { alive = false; };
  }, [user]);

  const canDricoin = u.canUnlockWithDricoin;
  const enough = balance != null && balance >= episode.dricoinPrice;

  const unlock = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api(`/billing/episodes/${episode.id}/unlock`, { method: 'POST', body: { confirmed: true }, idempotencyKey: newKey() });
      toast(r.alreadyUnlocked ? 'Already unlocked' : `Episode ${episode.number} unlocked`, 'success');
      onUnlocked?.();
    } catch (e) {
      setErr(e.code === 'INSUFFICIENT_DRICOIN' ? 'Not enough Dricoin. Top up in the Dricoin wallet.' : e.message);
    } finally { setBusy(false); }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="lock-title" onClick={(e) => e.stopPropagation()}>
        <div className="between">
          <div className="row">
            <span className="lock-dot" style={{ width: 40, height: 40 }}><Icon name="lock" size={20} /></span>
            <div>
              <h2 id="lock-title">Episode {episode.number} is locked</h2>
              <p className="small muted" style={{ margin: 0 }}>{episode.title} · {series.title}</p>
            </div>
          </div>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>

        {err && <div className="error" role="alert" style={{ marginTop: 12 }}>{err}</div>}

        {!confirming && (
          <div className="stack" style={{ marginTop: 16 }}>
            <p className="small muted" style={{ margin: 0 }}>Choose how to watch. Nothing is charged without your confirmation.</p>

            {series.subscriptionIncluded && (
              <div className="card">
                <div className="between"><strong>Premium subscription</strong><span className="chip chip-gold">Covers this series</span></div>
                <p className="small muted">Unlimited premium episodes in covered series, with no Dricoin needed.</p>
                <Link to={user ? '/subscription' : '/login'} className="btn btn-gold btn-block btn-sm">View plans</Link>
              </div>
            )}

            {series.goldCardEligible && (
              <div className="card">
                <div className="between"><strong>Gold Card</strong><span className="chip chip-gold">7 days</span></div>
                <p className="small muted">A Gold Card unlocks eligible episodes for 7 consecutive days. Win one on the Golden Wheel.</p>
                <Link to="/wheel" className="btn btn-ghost btn-block btn-sm">Go to Golden Wheel</Link>
              </div>
            )}

            {canDricoin ? (
              <div className="card">
                <div className="between"><strong className="row"><DricoinCoin /> Unlock with Dricoin</strong><strong>{episode.dricoinPrice} DRC</strong></div>
                <p className="small muted">Your balance: {balance == null ? '…' : `${balance} DRC`}{balance != null && !enough ? ' · not enough' : ''}</p>
                {enough ? (
                  <button className="btn btn-gold btn-block" onClick={() => setConfirming(true)} disabled={!user}>Unlock for {episode.dricoinPrice} DRC</button>
                ) : (
                  <button className="btn btn-ghost btn-block" onClick={() => nav('/dricoin/packages')}>Get Dricoin</button>
                )}
              </div>
            ) : null}

            {!user && <Link to="/login" className="btn btn-ghost btn-block">Sign in to unlock</Link>}
          </div>
        )}

        {confirming && (
          <div className="stack" style={{ marginTop: 16 }} role="group" aria-label="Confirm unlock">
            <div className="card card-gold">
              <strong>Confirm unlock</strong>
              <p className="small" style={{ margin: '6px 0 0' }}>
                This spends <strong>{episode.dricoinPrice} DRC</strong> from your balance of {balance} DRC.
                Episode {episode.number} stays unlocked for your account.
              </p>
            </div>
            <div className="grid-2">
              <button className="btn btn-ghost" onClick={() => setConfirming(false)} disabled={busy}>Cancel</button>
              <button className="btn btn-gold" onClick={unlock} disabled={busy}>{busy ? 'Unlocking…' : 'Confirm'}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
