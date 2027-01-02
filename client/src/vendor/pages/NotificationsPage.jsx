import { useState } from 'react';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import toast from 'react-hot-toast';
import { engagementService } from '../../services/engagementService.js';
import { extractError } from '../../utils/format.js';
import { Card, Empty, ErrorBox, Loading, PageHeader, displayDate, recordId, rowsFrom, useRemote } from '../components/shared.jsx';

const pageSize = 20;

export default function NotificationsPage() {
  const [page, setPage] = useState(1);
  const state = useRemote(() => engagementService.notifications('vendor', { page, limit: pageSize }), [page]);
  const rows = rowsFrom(state.data);
  const meta = state.data?.meta || {};
  const [busy, setBusy] = useState('');
  const unread = rows.filter((item) => !(item.readAt || item.isRead || item.read)).length;

  const markRead = async (item) => {
    const id = recordId(item);
    if (!id || item.readAt || item.isRead || item.read) return;
    setBusy(id);
    try { await engagementService.markRead('vendor', id); state.reload(); }
    catch (error) { toast.error(extractError(error)); }
    finally { setBusy(''); }
  };
  const markAll = async () => {
    setBusy('all');
    try { await engagementService.markAllRead('vendor'); toast.success('All notifications marked as read.'); state.reload(); }
    catch (error) { toast.error(extractError(error)); }
    finally { setBusy(''); }
  };

  return <>
    <PageHeader title="Notifications" description="Updates about your bookings, properties and partner account."
      actions={<button className="v-btn secondary" onClick={markAll} disabled={busy === 'all' || unread === 0}><CheckCheck size={15} /> Mark all as read</button>} />
    {state.loading ? <Loading message="Loading notifications…" /> : state.error ? <ErrorBox message={state.error} onRetry={state.reload} /> :
      <Card>
        {!rows.length ? <Empty icon={Inbox} title="You’re all caught up" description="New updates will appear here when there’s something to share." /> :
          <div style={{ display: 'grid' }}>
            {rows.map((item, index) => {
              const isRead = Boolean(item.readAt || item.isRead || item.read);
              return <article key={recordId(item) || index} className="vendor-notification-row" style={{ borderBottom: index < rows.length - 1 ? '1px solid #edf1f4' : 0, background: isRead ? '#fff' : '#fffaf6' }}>
                <span className="v-stat-icon"><Bell size={16} /></span>
                <div><b style={{ color: '#23384f', fontSize: 12 }}>{item.title || 'Partner update'}</b><p style={{ margin: '4px 0 6px', color: '#637286', fontSize: 11, lineHeight: 1.6 }}>{item.message || item.body || 'You have a new update.'}</p><small style={{ color: '#929eaa', fontSize: 9.5 }}>{displayDate(item.createdAt || item.sentAt)}{item.type ? ` · ${String(item.type).replace(/_/g, ' ')}` : ''}</small></div>
                {!isRead && <button className="v-btn secondary small" disabled={busy === recordId(item)} onClick={() => markRead(item)}>Mark read</button>}
              </article>;
            })}
          </div>}
        {(meta.totalPages > 1 || page > 1) && <div className="v-pagination"><span>Page {meta.page || page}{meta.totalPages ? ` of ${meta.totalPages}` : ''}</span><div><button disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>Previous</button><button disabled={meta.totalPages ? page >= meta.totalPages : rows.length < pageSize} onClick={() => setPage((v) => v + 1)}>Next</button></div></div>}
      </Card>}
  </>;
}
