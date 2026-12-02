import { api } from '../../services/api.js';
import { useAsync } from '../../hooks/useAsync.js';
import { fmtDateTimeFromIso } from '../../lib/format.js';
import { Alert, Empty, Spinner } from '../../components/ui.jsx';

export default function Notifications() {
  const { data, loading, error, reload } = useAsync(async () => (await api.get('/notifications')).data, []);

  const markRead = async (id) => { await api.patch(`/notifications/${id}/read`); reload(); };
  const markAll = async () => { await api.patch('/notifications/read-all'); reload(); };

  return (
    <main className="container page">
      <div className="page-header">
        <div><h1>Notifications</h1><p>Updates about your appointments.</p></div>
        {data && data.unread > 0 && <button className="btn secondary" type="button" onClick={markAll}>Mark all as read</button>}
      </div>
      {loading && !data && <Spinner />}
      <Alert>{error && error.message}</Alert>
      {data && (
        <div className="card">
          {data.notifications.length === 0 && <Empty>No notifications yet.</Empty>}
          {data.notifications.map((n) => (
            <div key={n.id} className={`notif${n.isRead ? '' : ' unread'}`}>
              <span className={`dot${n.isRead ? ' read' : ''}`} aria-hidden="true" />
              <div style={{ flex: 1 }}>
                <div>{n.message}</div>
                <div className="muted small">{fmtDateTimeFromIso(n.createdAt)}</div>
              </div>
              {!n.isRead && <button className="btn secondary small" type="button" onClick={() => markRead(n.id)}>Mark read</button>}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}
