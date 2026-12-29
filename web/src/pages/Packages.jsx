import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, newKey } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useToast } from '../lib/toast.jsx';
import { DricoinCoin } from '../components/Icon.jsx';
import { formatMoney } from '../lib/format.js';
import Empty from '../components/Empty.jsx';

/** Buying Dricoin: payment is created on the server, and credit happens only after the payment is confirmed. */
export default function Packages() {
  const { data, loading, error, reload } = useApi('/billing/packages', []);
  const [busy, setBusy] = useState(null);
  const [pending, setPending] = useState(null);
  const toast = useToast();
  const nav = useNavigate();

  const buy = async (pkg) => {
    setBusy(pkg.id);
    try {
      const c = await api('/billing/checkout', { method: 'POST', body: { kind: 'dricoin_package', itemId: pkg.id }, idempotencyKey: newKey() });
      setPending({ ...c, pkg });
    } catch (e) {
      if (e.status === 401) nav('/login', { state: { from: '/dricoin/packages' } });
      else toast(e.message, 'error');
    } finally { setBusy(null); }
  };

  const confirmSandbox = async () => {
    try {
      await api(pending.sandboxConfirmUrl.replace('/api', ''), { method: 'POST' });
      toast(`${(pending.pkg.dricoinAmount + pending.pkg.bonusAmount).toLocaleString()} DRC added to your wallet`, 'success');
      setPending(null);
      nav('/dricoin');
    } catch (e) { toast(e.message, 'error'); }
  };

  return (
    <main className="page">
      <h1>Buy Dricoin</h1>
      <p className="small muted">Packs are sold through the app store or payment provider. Dricoin is credited after the payment is confirmed.</p>
      {loading && !data && <div className="stack">{[1, 2, 3].map((i) => <div key={i} className="skeleton" style={{ height: 96 }} />)}</div>}
      {error && <Empty title="Packs unavailable" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />}
      <div className="stack">
        {data?.packages.map((p) => (
          <div key={p.id} className="card" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <DricoinCoin size="lg" />
            <div style={{ flex: 1 }}>
              <strong>{p.name}</strong>
              <div className="small muted">{p.dricoinAmount} DRC{p.bonusAmount ? ` + ${p.bonusAmount} bonus` : ''}</div>
            </div>
            <button className="btn btn-gold btn-sm" disabled={busy === p.id} onClick={() => buy(p)}>{formatMoney(p.priceCents, p.currency)}</button>
          </div>
        ))}
      </div>
      {pending && (
        <div className="modal-backdrop" role="presentation" onClick={() => setPending(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="chk" onClick={(e) => e.stopPropagation()}>
            <h2 id="chk">Confirm purchase</h2>
            <p className="small muted">{pending.pkg.name}: {pending.pkg.dricoinAmount + pending.pkg.bonusAmount} DRC for {formatMoney(pending.amountCents, pending.currency)}.</p>
            {pending.mode === 'sandbox' ? (
              <>
                <div className="card card-gold small">Sandbox checkout. No real payment is taken. Use this to test the flow.</div>
                <button className="btn btn-gold btn-block" style={{ marginTop: 12 }} onClick={confirmSandbox}>Complete sandbox payment</button>
              </>
            ) : (
              <p className="small muted">Continue to the secure checkout provider to complete payment.</p>
            )}
            <button className="btn btn-ghost btn-block" style={{ marginTop: 8 }} onClick={() => setPending(null)}>Cancel</button>
          </div>
        </div>
      )}
    </main>
  );
}
