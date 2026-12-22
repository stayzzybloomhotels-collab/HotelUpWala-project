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

  return <div className="relative">
    <button className={`w-[34px] h-[34px] relative grid place-items-center border-0 rounded-md text-admin-muted bg-transparent cursor-pointer hover:text-admin-accent hover:bg-admin-warning-soft [&.active]:text-admin-accent [&.active]:bg-admin-warning-soft${open ? ' active' : ''}`} onClick={toggle} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
      <Bell size={17} />{unread > 0 && <span className="min-w-[17px] h-[17px] absolute top-px right-0 grid place-items-center py-0 px-1.5 border-2 border-admin-white rounded-[10px] text-admin-white bg-admin-danger text-[10px] font-semibold">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <div className="w-[min(360px,_calc(100vw_-_24px))] absolute top-[calc(100% + 8px)] -right-12 z-[120] overflow-hidden border border-admin-border rounded-[10px] bg-admin-white shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)] max-[640px]:-right-10">
      <div className="min-h-14 flex items-center justify-between py-2.5 px-3.5 border-b border-admin-border-muted [&>div]:flex [&>div]:flex-col [&_strong]:text-admin-ink [&_strong]:text-[13px] [&_small]:text-admin-muted [&_small]:text-xs [&_button]:inline-flex [&_button]:items-center [&_button]:gap-[5px] [&_button]:py-[5px] [&_button]:px-2 [&_button]:border-0 [&_button]:rounded-[5px] [&_button]:text-admin-text-orange-dark [&_button]:bg-admin-warning-soft [&_button]:text-xs [&_button]:font-medium [&_button]:cursor-pointer"><div><strong>Notifications</strong><small>{unread ? `${unread} unread` : 'You’re all caught up'}</small></div>{unread > 0 && <button onClick={markAllRead}><CheckCheck size={14} />Mark all read</button>}</div>
      {loading ? <div className="flex items-center justify-center gap-2 p-6.5 text-admin-muted"><LoaderCircle size={17} className="animate-spin motion-reduce:animate-none motion-reduce:transition-none" />Loading…</div> : items.length ? <div className="max-h-[380px] overflow-y-auto">{items.map((item, index) => {
        const isRead = Boolean(item.readAt || item.isRead || item.read);
        return <button className={`w-full flex items-start gap-2.5 py-[11px] px-3.5 border-0 border-b border-admin-border-muted text-admin-text bg-admin-white text-left cursor-pointer hover:bg-admin-surface-soft [&.unread]:bg-admin-warning-bg-pale [&.unread_[data-tw-admin-notification-dot]]:bg-admin-accent${isRead ? '' : ' unread'}`} key={item._id || item.id || index} onClick={() => !isRead && markRead(item)}><span className="w-[7px] h-[7px] flex-[0_0_7px] mt-1.5 rounded-full bg-transparent"  data-tw-admin-notification-dot="" /><span className="min-w-0 flex flex-col [&_strong]:text-admin-ink [&_strong]:text-[13px] [&_strong]:font-semibold [&_small]:mt-0.5 [&_small]:text-admin-muted [&_small]:text-[12.5px] [&_small]:leading-[1.45] [&_small]:whitespace-normal [&_time]:mt-1.5 [&_time]:text-admin-subtle [&_time]:text-[11.5px]"><strong>{item.title || item.type || 'Notification'}</strong><small>{item.message || item.body || 'New platform activity'}</small><time>{formatDateTime(item.createdAt)}</time></span></button>;
      })}</div> : <div className="flex items-center justify-center gap-2 p-6.5 text-admin-muted">No notifications to display.</div>}
    </div>}
  </div>;
}
