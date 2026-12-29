import { api } from '../api/client.js';
import { useApi } from '../hooks.js';
import { useAuth } from '../lib/auth.jsx';
import Empty from '../components/Empty.jsx';
import { ListSkeleton } from '../components/Skeleton.jsx';
import { formatDateTime } from '../lib/format.js';

export default function Notifications() {
  const { user } = useAuth();
  const { data, loading, error, reload } = useApi('/notifications', [user?.id]);
  const markAll = async () => { await api('/notifications/read-all', { method: 'POST' }); reload(); };
  return (
    <main className="page">
      <div className="between"><h1>Notifications</h1>{data?.items?.some((n) => !n.read) && <button className="btn btn-ghost btn-sm" onClick={markAll}>Mark all read</button>}</div>
      {loading && !data && <ListSkeleton />}
      {error && <Empty title="Couldn't load notifications" text={error.message} action={<button className="btn btn-gold" onClick={reload}>Retry</button>} />}
      {data && data.items.length === 0 && <Empty title="You're all caught up" text="Gold Card news, reward events and new series appear here." />}
      <div className="list">
        {data?.items.map((n) => (
          <div key={n.id} className="list-item" style={{ alignItems: 'flex-start', opacity: n.read ? 0.7 : 1 }}>
            {!n.read && <span aria-label="Unread" style={{ width: 8, height: 8, borderRadius: 8, background: 'var(--gold-2)', marginTop: 6, flex: '0 0 auto' }} />}
            <div style={{ flex: 1 }}>
              <strong style={{ fontSize: 14 }}>{n.title}</strong>
              {n.body && <div className="small muted" style={{ marginTop: 2 }}>{n.body}</div>}
              <div className="small muted" style={{ marginTop: 4 }}>{formatDateTime(n.createdAt)}</div>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
