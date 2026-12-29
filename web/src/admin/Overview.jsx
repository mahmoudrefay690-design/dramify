import { useApi } from '../hooks.js';
import Empty from '../components/Empty.jsx';
import { formatMoney } from '../lib/format.js';

export default function Overview() {
  const { data, loading, error, reload } = useApi('/admin/overview', []);
  if (loading && !data) return <div className="skeleton" style={{ height: 240 }} />;
  if (error) return <Empty title="Dashboard unavailable" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />;
  const kpis = [
    ['Registered users', data.users], ['New users (24h)', data.newUsers24h], ['Active (24h)', data.activeUsers24h],
    ['Video views', data.videoViews], ['Active subscriptions', data.activeSubscriptions], ['Dricoin sold', formatMoney(data.dricoinSoldCents)],
    ['Dricoin in wallets', data.dricoinCirculating], ['Gold Cards issued', data.goldCardsIssued], ['Wheel spins', data.wheelSpins],
    ['Open tickets', data.openTickets], ['Open reports', data.openReports],
  ];
  return (
    <>
      <h1>Overview</h1>
      {data.alerts.length > 0 && (
        <div className="stack" style={{ marginBottom: 14 }}>
          {data.alerts.map((a, i) => <div key={i} className={a.level === 'warning' ? 'error' : 'success'} role="status">{a.text}</div>)}
        </div>
      )}
      <div className="kpis">
        {kpis.map(([l, v]) => <div key={l} className="card stat"><div className="v">{v}</div><div className="l">{l}</div></div>)}
      </div>
      <section className="section">
        <div className="section-head"><h2>Reward distribution</h2></div>
        <div className="table-wrap">
          <table className="table"><thead><tr><th scope="col">Reward</th><th scope="col">Spins</th></tr></thead>
            <tbody>{data.rewardDistribution.length ? data.rewardDistribution.map((r) => <tr key={r.label}><td>{r.label}</td><td>{r.count}</td></tr>) : <tr><td colSpan={2} className="muted">No spins yet</td></tr>}</tbody></table>
        </div>
      </section>
      <section className="section">
        <div className="section-head"><h2>Popular series</h2></div>
        <div className="table-wrap">
          <table className="table"><thead><tr><th scope="col">Title</th><th scope="col">Views</th><th scope="col">Popularity</th></tr></thead>
            <tbody>{data.popularSeries.map((s) => <tr key={s.id}><td>{s.title}</td><td>{s.views}</td><td>{s.popularity}</td></tr>)}</tbody></table>
        </div>
      </section>
    </>
  );
}
