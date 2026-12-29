import { useApi } from '../hooks.js';
import Empty from '../components/Empty.jsx';
import { formatDateTime } from '../lib/format.js';

export default function Audit() {
  const { data, loading, error, reload } = useApi('/admin/audit', []);
  if (loading && !data) return <div className="skeleton" style={{ height: 200 }} />;
  if (error) return <Empty title="Couldn't load the audit log" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />;
  return (
    <>
      <h1>Audit log</h1>
      <p className="small muted">Every admin and sensitive server-side action. Read-only.</p>
      <div className="table-wrap">
        <table className="table"><thead><tr><th scope="col">When</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Details</th></tr></thead>
          <tbody>{data.items.map((a) => (
            <tr key={a.id}><td>{formatDateTime(a.created_at)}</td><td className="small">{a.actor_id ? a.actor_id.slice(0, 8) : 'system'}</td><td>{a.action}</td>
              <td className="small">{a.target_type}{a.target_id ? ` · ${String(a.target_id).slice(0, 8)}` : ''}</td>
              <td className="small muted" style={{ maxWidth: 260, wordBreak: 'break-word' }}>{Object.keys(a.details || {}).length ? JSON.stringify(a.details) : '—'}</td></tr>
          ))}</tbody></table>
      </div>
    </>
  );
}
