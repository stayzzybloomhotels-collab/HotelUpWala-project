import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MessageSquareText, Star } from 'lucide-react';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import { Card, ErrorBox, Loading, PageHeader, Table, displayDate, recordId, rowsFrom, useRemote } from '../components/shared.jsx';

const pageSize = 12;

export default function ReviewsPage() {
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get('propertyId') || '';
  const feedbackView = searchParams.get('view') === 'feedback';
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [propertyId]);
  const state = useRemote(
    () => vendorService.listReviews({ page, limit: pageSize, ...(propertyId ? { hotelId: propertyId } : {}) }),
    [page, propertyId],
  );
  const rows = rowsFrom(state.data);
  const meta = state.data?.meta || {};

  const columns = [
    { key: 'guest', label: 'Guest', render: (row) => <><b className="v-table-primary">{row.guest || row.user?.name || 'Guest'}</b><span className="v-table-sub">{displayDate(row.createdAt)}</span></> },
    { key: 'hotel', label: 'Property', render: (row) => row.hotel || row.hotelName || '—' },
    { key: 'rating', label: 'Rating', render: (row) => <span className="v-stars">{'★'.repeat(Math.max(0, Math.min(5, Number(row.rating) || 0)))}{'☆'.repeat(5 - Math.max(0, Math.min(5, Number(row.rating) || 0)))}</span> },
    { key: 'comment', label: 'Guest review', render: (row) => <span title={row.comment || ''}>{row.title ? <><b className="v-table-primary">{row.title}</b><span className="v-table-sub">{row.comment || '—'}</span></> : row.comment || '—'}</span> },
    { key: 'reply', label: 'Your reply', render: (row) => row.vendorReply?.text || row.reply?.text || 'Not replied' },
    { key: 'actions', label: '', render: (row) => <ReplyButton review={row} onSaved={state.reload} /> },
  ];

  return <>
    <PageHeader
      title={feedbackView ? 'Guest Feedback' : 'Guest reviews'}
      description="Read what guests share about their stay and respond thoughtfully."
    />
    <p style={{ margin: '0 0 12px', color: '#758396', fontSize: 11 }}>Guest ratings and review text are fixed; you can add or update your reply.</p>
    {state.loading ? <Loading message="Loading guest reviews…" /> : state.error ? <ErrorBox message={state.error} onRetry={state.reload} /> :
      <Card><Table columns={columns} rows={rows} empty={{ icon: Star, title: 'No guest reviews yet', description: 'Reviews will show up here once guests share feedback about your properties.' }} />
        {(meta.totalPages > 1 || page > 1) && <div className="v-pagination"><span>Page {meta.page || page}{meta.totalPages ? ` of ${meta.totalPages}` : ''}</span><div><button disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>Previous</button><button disabled={meta.totalPages ? page >= meta.totalPages : rows.length < pageSize} onClick={() => setPage((v) => v + 1)}>Next</button></div></div>}
      </Card>}
  </>;
}

function ReplyButton({ review, onSaved }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try { await vendorService.replyReview(recordId(review), text.trim()); toast.success('Your reply was posted.'); setText(''); setOpen(false); onSaved(); }
    catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };
  if (!open) return <button className="v-btn secondary small" onClick={() => setOpen(true)}><MessageSquareText size={13} /> {review.vendorReply?.text || review.reply?.text ? 'Update reply' : 'Reply'}</button>;
  return <form className="vendor-review-reply-form" onSubmit={submit}>
    <input value={text} onChange={(event) => setText(event.target.value)} minLength={2} maxLength={1000} required placeholder="Write your reply…" aria-label="Review reply" style={{ padding: '7px 8px', border: '1px solid #dfe5eb', borderRadius: 6, fontSize: 10 }} />
    <button className="v-btn small" disabled={busy || text.trim().length < 2}>{busy ? '…' : 'Post'}</button>
    <button type="button" className="v-btn secondary small" onClick={() => setOpen(false)}>×</button>
  </form>;
}
