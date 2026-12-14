import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, CircleDollarSign, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import { Card, CardBody, ErrorBox, Field, Loading, PageHeader, Status, Table, displayDate, money, recordId, rowsFrom, useRemote } from '../components/shared.jsx';

const pageSize = 12;

export default function EarningsPage() {
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get('propertyId') || '';
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [propertyId]);
  const scope = propertyId ? { hotelId: propertyId } : {};
  const summaryState = useRemote(() => vendorService.financeSummary(scope), [propertyId]);
  const transactionState = useRemote(() => vendorService.financeTransactions({ page, limit: pageSize, ...scope }), [page, propertyId]);
  const payoutState = useRemote(() => vendorService.listPayouts({ page: 1, limit: 8 }), []);
  const summary = summaryState.data || {};
  const transactions = rowsFrom(transactionState.data);
  const payouts = rowsFrom(payoutState.data);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [requestError, setRequestError] = useState('');
  const meta = transactionState.data?.meta || {};

  const request = async (event) => {
    event.preventDefault();
    setBusy(true); setRequestError('');
    try {
      await vendorService.requestPayout({ amount: Number(amount), ...(note.trim() ? { note: note.trim() } : {}) });
      toast.success('Payout request submitted.');
      setAmount(''); setNote('');
      summaryState.reload(); payoutState.reload(); transactionState.reload();
    } catch (error) {
      const message = extractError(error);
      setRequestError(message); toast.error(message);
    } finally { setBusy(false); }
  };
  const cancel = async (payout) => {
    if (!window.confirm('Cancel this payout request?')) return;
    setBusy(true);
    try { await vendorService.cancelPayout(recordId(payout)); toast.success('Payout request cancelled.'); summaryState.reload(); payoutState.reload(); }
    catch (error) { toast.error(extractError(error)); }
    finally { setBusy(false); }
  };
  const downloadStatement = async () => {
    setBusy(true);
    try {
      const response = await vendorService.downloadStatementCsv(scope);
      const blob = new Blob([response.data], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = 'hotelupwala-finance-statement.csv'; anchor.click();
      window.URL.revokeObjectURL(url);
    } catch (error) { toast.error(extractError(error, 'Could not download your statement.')); }
    finally { setBusy(false); }
  };

  const transactionsColumns = [
    { key: 'createdAt', label: 'Date', render: (row) => displayDate(row.createdAt) },
    { key: 'description', label: 'Description', render: (row) => <><b className="v-table-primary">{row.description || String(row.type || 'Ledger entry').replace(/_/g, ' ')}</b><span className="v-table-sub">{String(row.type || '').replace(/_/g, ' ')}</span></> },
    { key: 'grossAmount', label: 'Gross', render: (row) => money(row.grossAmount) },
    { key: 'commissionAmount', label: 'Commission', render: (row) => money(row.commissionAmount) },
    { key: 'availableDelta', label: 'Available change', render: (row) => money(row.availableDelta) },
  ];
  const payoutColumns = [
    { key: 'payoutNumber', label: 'Payout', render: (row) => <><b className="v-table-primary">{row.payoutNumber || recordId(row)}</b><span className="v-table-sub">{displayDate(row.createdAt)}</span></> },
    { key: 'amount', label: 'Amount', render: (row) => money(row.amount) },
    { key: 'status', label: 'Status', render: (row) => <Status value={row.status} /> },
    { key: 'action', label: '', render: (row) => row.status === 'requested' ? <button className="v-btn danger small" disabled={busy} onClick={() => cancel(row)}>Cancel request</button> : null },
  ];

  return <>
    <PageHeader title="Earnings & payouts" description="Follow your booking earnings, available balance and payout history."
      actions={<button className="v-btn secondary" onClick={downloadStatement} disabled={busy}><ArrowDownToLine size={15} /> Download statement</button>} />
    {summaryState.loading ? <Loading message="Loading finance summary…" /> : summaryState.error ? <ErrorBox message={summaryState.error} onRetry={summaryState.reload} /> :
      <div className="v-stat-grid">
        <Stat label="Available balance" value={money(summary.availableBalance)} icon={Wallet} note="Eligible for payout" />
        <Stat label="Pending settlement" value={money(summary.pendingSettlement)} icon={CircleDollarSign} note="Pending settlement" />
        <Stat label="Total net earnings" value={money(summary.totalNetEarnings)} icon={CircleDollarSign} note="After platform commission" />
        <Stat label="Paid out" value={money(summary.paidOut)} icon={ArrowDownToLine} note="Payouts completed" />
      </div>}
    <div className="v-grid-two">
      <Card title="Ledger activity">
        {transactionState.loading ? <Loading message="Loading transactions…" /> : transactionState.error ? <ErrorBox message={transactionState.error} onRetry={transactionState.reload} /> :
          <><Table columns={transactionsColumns} rows={transactions} empty={{ icon: CircleDollarSign, title: 'No ledger activity yet', description: 'Booking earnings and account adjustments will appear here.' }} />
            {(meta.totalPages > 1 || page > 1) && <div className="v-pagination"><span>Page {meta.page || page}{meta.totalPages ? ` of ${meta.totalPages}` : ''}</span><div><button disabled={page <= 1} onClick={() => setPage((v) => v - 1)}>Previous</button><button disabled={meta.totalPages ? page >= meta.totalPages : transactions.length < pageSize} onClick={() => setPage((v) => v + 1)}>Next</button></div></div>}</>}
      </Card>
      <Card title="Request a payout">
        <CardBody>
          <div className="v-alert">Payouts require an approved account, verified KYC and saved bank details. The server verifies your available balance and minimum amount.</div>
          {requestError && <div className="v-alert error" role="alert">{requestError}</div>}
          <form onSubmit={request} style={{ display: 'grid', gap: 12 }}>
            <Field label="Amount (₹)" type="number" min="0.01" step="0.01" value={amount} onChange={setAmount} required placeholder={summary.availableBalance === undefined ? 'Enter amount' : `Available: ₹${Number(summary.availableBalance).toLocaleString('en-IN')}`} />
            <Field label="Note (optional)" value={note} onChange={setNote} placeholder="Add a short note" maxLength={300} />
            <button className="v-btn" disabled={busy || !amount}>{busy ? 'Submitting…' : 'Request payout'}</button>
          </form>
        </CardBody>
      </Card>
    </div>
    <Card title="Recent payouts" style={{ marginTop: 16 }}>
      {payoutState.loading ? <Loading message="Loading payouts…" /> : payoutState.error ? <ErrorBox message={payoutState.error} onRetry={payoutState.reload} /> :
        <Table columns={payoutColumns} rows={payouts} empty={{ icon: Wallet, title: 'No payouts yet', description: 'Your payout requests and their current status will be shown here.' }} />}
    </Card>
  </>;
}

function Stat({ icon: Icon, label, value, note }) {
  return <div className="v-stat"><div className="v-stat-top">{label}<span className="v-stat-icon"><Icon size={16} /></span></div><div className="v-stat-value">{value}</div><div className="v-stat-note">{note}</div></div>;
}
