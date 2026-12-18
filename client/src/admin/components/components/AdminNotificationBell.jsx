import { useCallback, useEffect, useState } from 'react';
import { Bell, CheckCheck, LoaderCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { useSocket } from '../../../context/SocketContext.jsx';
import { engagementService } from '../../../services/engagementService.js';
import { extractError, formatDateTime } from '../../../utils/format.js';
import { getRows } from '../utils/adminUtils.js';

function unreadValue(value) {
  if (typeof value === 'number') return value;
  return Number(value?.unread ?? value?.unreadCount ?? value?.count ?? 0);
}

export default function AdminNotificationBell() {
  const { subscribe } = useSocket('admin');
  const [unread, setUnread] = useState(0);
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const refreshCount = useCallback(async () => {
    try { setUnread(unreadValue(await engagementService.unreadCount('admin'))); } catch { setUnread(0); }
  }, []);

  const loadNotifications = useCallback(async () => {
    setLoading(true);
    try {
      setItems(getRows(await engagementService.notifications('admin', { page: 1, limit: 6 })));
    } catch (error) {
      toast.error(extractError(error, 'Could not load notifications.'));
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { refreshCount(); }, [refreshCount]);
  useEffect(() => subscribe((ev) => {
    if (ev === 'notification') {
      refreshCount();
      if (open) loadNotifications();
    }
  }), [subscribe, open, refreshCount, loadNotifications]);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) await loadNotifications();
  }

  async function markRead(item) {
    const id = item._id || item.id;
    if (!id) return;
    try {
      await engagementService.markRead('admin', id);
      setItems((current) => current.map((entry) => (entry._id || entry.id) === id ? { ...entry, readAt: new Date().toISOString() } : entry));
      await refreshCount();
    } catch (error) { toast.error(extractError(error, 'Could not update notification.')); }
  }

  async function markAllRead() {
    try {
      await engagementService.markAllRead('admin');
      setItems((current) => current.map((item) => ({ ...item, readAt: item.readAt || new Date().toISOString() })));
      setUnread(0);
    } catch (error) { toast.error(extractError(error, 'Could not mark notifications as read.')); }
  }

  return <div className="admin-notification-wrap">
    <button className={`admin-notification-button${open ? ' active' : ''}`} onClick={toggle} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
      <Bell size={17} />{unread > 0 && <span className="admin-notification-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <div className="admin-notification-popover">
      <div className="admin-notification-header"><div><strong>Notifications</strong><small>{unread ? `${unread} unread` : 'You’re all caught up'}</small></div>{unread > 0 && <button onClick={markAllRead}><CheckCheck size={14} />Mark all read</button>}</div>
      {loading ? <div className="admin-notification-loading"><LoaderCircle size={17} className="admin-spin" />Loading…</div> : items.length ? <div className="admin-notification-list">{items.map((item, index) => {
        const isRead = Boolean(item.readAt || item.isRead || item.read);
        return <button className={`admin-notification-item${isRead ? '' : ' unread'}`} key={item._id || item.id || index} onClick={() => !isRead && markRead(item)}><span className="admin-notification-dot" /><span className="admin-notification-copy"><strong>{item.title || item.type || 'Notification'}</strong><small>{item.message || item.body || 'New platform activity'}</small><time>{formatDateTime(item.createdAt)}</time></span></button>;
      })}</div> : <div className="admin-notification-empty">No notifications to display.</div>}
    </div>}
  </div>;
}
