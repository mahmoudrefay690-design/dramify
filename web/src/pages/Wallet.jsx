import { Link } from 'react-router-dom';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import { DricoinCoin } from '../components/Icon.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import Empty from '../components/Empty.jsx';
import { formatDateTime } from '../lib/format.js';

const TYPE_LABEL = {
  purchase: 'Purchase', reward: 'Reward', spin_reward: 'Golden Wheel', episode_unlock: 'Episode unlock',
  admin_adjustment: 'Adjustment', refund: 'Refund', daily_bonus: 'Daily bonus', task_reward: 'Mission reward',
};

export default function Wallet() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi('/wallet', []);
  const summary = data || {};
  return (
    <main className="page">
      <h1>Dricoin</h1>
      <div className="card card-gold" style={{ textAlign: 'center', padding: 22 }}>
        <div className="row" style={{ justifyContent: 'center' }}>
          <DricoinCoin size="lg" />
        </div>
        <div className="small muted" style={{ marginTop: 8 }}>Balance</div>
        <div style={{ fontSize: 40, fontWeight: 900 }} data-testid="balance">{loading && !data ? '…' : (summary.balance ?? 0).toLocaleString()} <span style={{ fontSize: 16, color: 'var(--gold-2)' }}>DRC</span></div>
        <p className="small muted" style={{ margin: '6px 0 0' }}>Dricoin is a virtual in-app currency. It has no cash value.</p>
        <div className="grid-3" style={{ marginTop: 16, gap: 8 }}>
          <div><div className="small muted">Earned</div><strong>{summary.earned ?? 0}</strong></div>
          <div><div className="small muted">Purchased</div><strong>{summary.purchased ?? 0}</strong></div>
          <div><div className="small muted">Spent</div><strong>{summary.spent ?? 0}</strong></div>
        </div>
        <div className="row" style={{ justifyContent: 'center', marginTop: 16, gap: 8 }}>
          <Link to="/dricoin/packages" className="btn btn-gold btn-sm">Buy Dricoin</Link>
          <Link to="/rewards" className="btn btn-ghost btn-sm">Earn free</Link>
        </div>
      </div>

      <section className="section">
        <div className="section-head"><h2>Transactions</h2></div>
        {loading && !data && <ListSkeleton count={3} />}
        {error && <Empty title="Couldn't load your wallet" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />}
        {data && data.transactions.length === 0 && <Empty title="No transactions yet" text="Claim your daily bonus or buy a pack to get started." />}
        {data && data.transactions.length > 0 && (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th scope="col">Date</th><th scope="col">Type</th><th scope="col">Amount</th><th scope="col">Balance</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {data.transactions.map((t) => (
                  <tr key={t.id}>
                    <td>{formatDateTime(t.createdAt)}</td>
                    <td>{TYPE_LABEL[t.type] || t.type}<div className="small muted">{t.note}</div></td>
                    <td className={t.direction === 'credit' ? 'ok' : ''} style={{ color: t.direction === 'credit' ? 'var(--ok)' : '#ff8a8e', whiteSpace: 'nowrap' }}>
                      {t.direction === 'credit' ? '+' : '−'}{t.amount}
                    </td>
                    <td>{t.balanceAfter}</td>
                    <td><span className={`chip ${t.status === 'completed' ? 'chip-ok' : ''}`}>{t.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {!user && <p className="small muted">Sign in to see your wallet.</p>}
      <Link to="/subscription" className="btn btn-ghost btn-block" style={{ marginTop: 10 }}>Premium subscription</Link>
    </main>
  );
}
