import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import AdminResourcePage from "../components/resources/AdminResourcePage.jsx";
import { adminService } from "../../../services/adminService.js";

const VALID_TABS = new Set(['messages', 'tickets', 'announcements', 'newsletter']);

export function InboxPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = VALID_TABS.has(searchParams.get('tab')) ? searchParams.get('tab') : 'messages';
  const [type, setType] = useState(initialTab);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && VALID_TABS.has(tabParam) && tabParam !== type) {
      setType(tabParam);
    }
  }, [searchParams, type]);

  const selectTab = (next) => {
    setType(next);
    setSearchParams(next === 'messages' ? {} : { tab: next }, { replace: true });
  };

  const fetcher = useCallback((params) => {
    if (type === 'messages') return adminService.listContactMessages(params);
    if (type === 'tickets') return adminService.listTickets(params);
    if (type === 'newsletter') return adminService.listNewsletterSubscribers(params);
    return adminService.listAnnouncements(params);
  }, [type]);

  const actions = type === 'messages' ? [
    { label: 'Mark in progress', run: (row) => adminService.updateContactMessage(row._id || row.id, { status: 'in_progress' }) },
    { label: 'Resolve', confirm: true, run: (row) => adminService.updateContactMessage(row._id || row.id, { status: 'resolved' }) },
  ] : type === 'tickets' ? [
    { label: 'Reply', run: (row) => { const message = window.prompt('Write a reply to the customer'); return message?.trim() ? adminService.replyTicket(row._id || row.id, message.trim()) : false; } },
    { label: 'Resolve', confirm: true, run: (row) => adminService.updateTicket(row._id || row.id, { status: 'resolved' }) },
  ] : type === 'newsletter' ? [
    { label: 'Remove', tone: 'danger', confirm: true, run: (row) => adminService.removeNewsletterSubscriber(row._id || row.id) },
  ] : [];

  const createBroadcast = type === 'announcements' ? {
    label: 'Send broadcast',
    confirm: true,
    submit: (payload) => adminService.broadcastNotification(payload),
    fields: [
      { name: 'audience', label: 'Audience', type: 'select', options: [{ value: 'all', label: 'All customers & vendors' }, { value: 'customer', label: 'Customers only' }, { value: 'vendor', label: 'Vendors only' }] },
      { name: 'title', label: 'Title' },
      { name: 'message', label: 'Message', type: 'textarea' },
    ],
  } : undefined;

  const cols = type === 'messages'
    ? [{ key: 'name', label: 'From' }, { key: 'email', label: 'Email' }, { key: 'subject', label: 'Subject' }, { key: 'message', label: 'Message' }, { key: 'status', label: 'Status', status: true }, { key: 'createdAt', label: 'Received', date: true }]
    : type === 'tickets'
      ? [{ key: 'ticketNumber', label: 'Ticket' }, { key: 'subject', label: 'Subject' }, { key: 'userId.name', label: 'Customer' }, { key: 'priority', label: 'Priority' }, { key: 'status', label: 'Status', status: true }, { key: 'createdAt', label: 'Opened', date: true }]
      : type === 'newsletter'
        ? [{ key: 'email', label: 'Subscriber email' }, { key: 'createdAt', label: 'Subscribed on', date: true }]
        : [{ key: 'title', label: 'Title' }, { key: 'message', label: 'Message' }, { key: 'recipients', label: 'Recipients' }, { key: 'read', label: 'Read' }, { key: 'sentAt', label: 'Sent at', date: true }];

  const titles = {
    messages: ['Contact messages', 'Respond to customer inquiries submitted from the website.'],
    tickets: ['Support tickets', 'Reply to and resolve customer & vendor support tickets.'],
    announcements: ['Platform announcements', 'Broadcast notifications to customers and vendors.'],
    newsletter: ['Newsletter subscribers', 'View, search and manage email newsletter subscriptions.'],
  };

  return (
    <div className="admin-page">
      <div className="admin-segmented">
        <button className={type === 'messages' ? 'selected' : ''} onClick={() => selectTab('messages')}>Contact messages</button>
        <button className={type === 'tickets' ? 'selected' : ''} onClick={() => selectTab('tickets')}>Support tickets</button>
        <button className={type === 'newsletter' ? 'selected' : ''} onClick={() => selectTab('newsletter')}>Newsletter subscribers</button>
        <button className={type === 'announcements' ? 'selected' : ''} onClick={() => selectTab('announcements')}>Broadcasts</button>
      </div>
      <AdminResourcePage
        key={type}
        title={titles[type][0]}
        subtitle={titles[type][1]}
        fetcher={fetcher}
        searchable={type === 'newsletter'}
        columns={cols}
        actions={actions}
        create={createBroadcast}
      />
    </div>
  );
}
