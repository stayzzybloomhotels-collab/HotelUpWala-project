import { useState } from 'react';
import { ArrowLeft, CircleHelp, MessageSquareText, Plus, Send } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { engagementService } from '../../services/engagementService.js';
import { extractError } from '../../utils/format.js';
import { Card, CardBody, Empty, ErrorBox, Field, Loading, PageHeader, Status, Table, displayDate, recordId, rowsFrom, useRemote } from '../components/shared.jsx';

const pageSize = 12;

export default function SupportPage() {
  const { ticketId } = useParams();
  return ticketId ? <TicketDetail ticketId={ticketId} /> : <TicketList />;
}

function TicketList() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const ticketsView = searchParams.get('view') === 'tickets';
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subject: '', message: '', category: 'other', priority: 'normal' });
  const [busy, setBusy] = useState(false);
  const state = useRemote(() => engagementService.myTickets('vendor', { page, limit: pageSize }), [page]);
  const rows = rowsFrom(state.data);
  const meta = state.data?.meta || {};
  const set = (key) => (value) => setForm((current) => ({ ...current, [key]: value }));

  const createTicket = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      const ticket = await engagementService.createTicket('vendor', { ...form, subject: form.subject.trim(), message: form.message.trim() });
      toast.success('Support request created.');
      setOpen(false); setForm({ subject: '', message: '', category: 'other', priority: 'normal' });
      state.reload();
      const created = ticket?.id || ticket?._id;
      if (created) navigate(`/vendor/support/${created}`);
    } catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };

  const columns = [
    { key: 'subject', label: 'Request', render: (ticket) => <Link className="v-link" to={`/vendor/support/${recordId(ticket)}`}>{ticket.subject || 'Support request'}<span className="v-table-sub">{ticket.ticketNumber || recordId(ticket)}</span></Link> },
    { key: 'hotelId', label: 'Property', render: (ticket) => ticket.hotelId?._id
      ? <Link className="v-link" to={`/vendor/properties/${recordId(ticket.hotelId)}`}>{ticket.hotelId.hotelName || 'View property'}</Link>
      : '—' },
    { key: 'category', label: 'Category', render: (ticket) => String(ticket.category || 'other').replace(/_/g, ' ') },
    { key: 'status', label: 'Status', render: (ticket) => <Status value={ticket.status} /> },
    { key: 'createdAt', label: 'Created', render: (ticket) => displayDate(ticket.createdAt) },
    { key: 'updatedAt', label: 'Last update', render: (ticket) => displayDate(ticket.updatedAt || ticket.createdAt) },
  ];

  return <>
    <PageHeader title={ticketsView ? 'Support Tickets' : 'Partner support'} description="Raise a request or follow up on an existing conversation."
      actions={<button className="v-btn" onClick={() => setOpen((v) => !v)}><Plus size={15} /> New request</button>} />
    {open && <Card title="Tell us how we can help" style={{ marginBottom: 16 }}><CardBody>
      <form onSubmit={createTicket}>
        <div className="v-form-grid">
          <Field label="Subject" value={form.subject} onChange={set('subject')} minLength={5} maxLength={150} required placeholder="A short summary of the issue" />
          <Field label="Category" value={form.category} onChange={set('category')} options={['booking', 'payment', 'refund', 'property', 'account', 'payout', 'other']} />
          <Field label="Priority" value={form.priority} onChange={set('priority')} options={['low', 'normal', 'high']} />
          <Field label="Details" value={form.message} onChange={set('message')} rows={4} minLength={10} maxLength={3000} required placeholder="Include any details that will help us understand your request." className="full" />
        </div>
        <div className="v-form-actions"><button type="button" className="v-btn secondary" onClick={() => setOpen(false)}>Cancel</button><button className="v-btn" disabled={busy}>{busy ? 'Sending…' : <><Send size={14} /> Send request</>}</button></div>
      </form>
    </CardBody></Card>}
    {state.loading ? <Loading message="Loading support requests…" /> : state.error ? <ErrorBox message={state.error} onRetry={state.reload} /> :
      <Card><Table columns={columns} rows={rows} empty={{ icon: CircleHelp, title: 'No support requests', description: 'If something comes up, create a request and our partner team will follow up.', action: <button className="v-btn" onClick={() => setOpen(true)}><Plus size={14} /> New request</button> }} />
        {(meta.totalPages > 1 || page > 1) && <div className="v-pagination"><span>Page {meta.page || page}{meta.totalPages ? ` of ${meta.totalPages}` : ''}</span><div><button disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>Previous</button><button disabled={meta.totalPages ? page >= meta.totalPages : rows.length < pageSize} onClick={() => setPage((v) => v + 1)}>Next</button></div></div>}
      </Card>}
  </>;
}

function TicketDetail({ ticketId }) {
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const state = useRemote(() => engagementService.getTicket('vendor', ticketId), [ticketId]);
  const ticket = state.data || {};
  const messages = rowsFrom(ticket.messages);
  const closed = ['closed', 'resolved'].includes(ticket.status);

  const sendReply = async (event) => {
    event.preventDefault(); setBusy(true);
    try { await engagementService.replyTicket('vendor', ticketId, reply.trim()); setReply(''); toast.success('Reply sent.'); state.reload(); }
    catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };
  const close = async () => {
    if (!window.confirm('Close this support request?')) return;
    setBusy(true);
    try { await engagementService.closeTicket('vendor', ticketId); toast.success('Request closed.'); state.reload(); }
    catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };

  if (state.loading) return <><PageHeader title="Support request" /><Loading /></>;
  if (state.error) return <><PageHeader title="Support request" /><ErrorBox message={state.error} onRetry={state.reload} /></>;

  return <>
    <PageHeader title={ticket.subject || 'Support request'} description={`${ticket.ticketNumber || ''}${ticket.category ? ` · ${ticket.category}` : ''}`}
      back={<Link className="vendor-auth-back" to="/vendor/support"><ArrowLeft size={14} /> All requests</Link>}
      actions={<>{ticket.hotelId?._id && <Link className="v-btn secondary" to={`/vendor/properties/${recordId(ticket.hotelId)}`}>View {ticket.hotelId.hotelName || 'property'}</Link>}<Status value={ticket.status} />{!closed && <button className="v-btn secondary" disabled={busy} onClick={close}>Close request</button>}</>} />
    <Card title="Conversation">
      {messages.length ? <div style={{ display: 'grid', gap: 12, padding: 18 }}>
        {messages.map((message, index) => <article key={recordId(message) || index} style={{ maxWidth: '85%', padding: 13, borderRadius: 9, background: message.senderRole === 'vendor' ? '#fff5ee' : '#f3f6f9' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 15 }}><b style={{ color: '#30465d', fontSize: 10.5 }}>{message.senderName || message.senderRole || 'Support'}</b><small style={{ color: '#929eaa', fontSize: 9 }}>{displayDate(message.createdAt)}</small></div>
          <p style={{ margin: '7px 0 0', color: '#536377', fontSize: 11.5, whiteSpace: 'pre-wrap' }}>{message.message || message.body || ''}</p>
        </article>)}
      </div> : <CardBody><Empty icon={MessageSquareText} title="Conversation started" description={ticket.message || 'Send a reply to add more details to this request.'} /></CardBody>}
      {!closed && <CardBody><form onSubmit={sendReply}>
        <Field label="Reply" value={reply} onChange={setReply} rows={3} minLength={2} maxLength={3000} required placeholder="Write a reply…" />
        <div className="v-form-actions"><button className="v-btn" disabled={busy || reply.trim().length < 2}>{busy ? 'Sending…' : <><Send size={14} /> Send reply</>}</button></div>
      </form></CardBody>}
    </Card>
  </>;
}
