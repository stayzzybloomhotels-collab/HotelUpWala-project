import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowDownToLine, BadgeDollarSign, CircleDollarSign, FileText, Percent, ReceiptText, Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import {
  Card, ErrorBox, Loading, PageHeader, Pager, Status, Table,
  displayDate, money, recordId, rowsFrom, useRemote, useWithProperty,
} from '../components/shared.jsx';

const pageSize = 15;

const describe = (row) => row.description || String(row.type || 'Ledger entry').replace(/_/g, ' ');

// One definition per sidebar entry. The data comes from the same finance endpoints the Earnings page uses.
const VIEWS = {
  transactions: {
    path: '/vendor/booking-transactions',
    tab: 'Transactions',
    title: 'Booking Transactions',
    description: 'Every ledger entry created by your booking activity.',
    cardTitle: 'Booking transactions',
    icon: ReceiptText,
    empty: { icon: CircleDollarSign, title: 'No transactions yet', description: 'Booking ledger entries will appear here once guests book your properties.' },
    columns: [
      { key: 'createdAt', label: 'Date', render: (row) => displayDate(row.createdAt) },
      { key: 'description', label: 'Description', render: (row) => <><b className="v-table-primary">{describe(row)}</b><span className="v-table-sub">{String(row.type || '').replace(/_/g, ' ')}</span></> },
      { key: 'grossAmount', label: 'Gross', render: (row) => money(row.grossAmount) },
      { key: 'availableDelta', label: 'Available change', render: (row) => money(row.availableDelta) },
    ],
  },
  settlements: {
    path: '/vendor/settlements',
    tab: 'Settlements',
    title: 'Settlements',
    description: 'Your payout requests and their current status.',
    cardTitle: 'Payout requests',
    icon: BadgeDollarSign,
    empty: { icon: Wallet, title: 'No settlements yet', description: 'Payout requests you make from Earnings Overview will appear here.' },
    columns: [
      { key: 'payoutNumber', label: 'Payout', render: (row) => <><b className="v-table-primary">{row.payoutNumber || recordId(row)}</b><span className="v-table-sub">{displayDate(row.createdAt)}</span></> },
      { key: 'amount', label: 'Amount', render: (row) => money(row.amount) },
      { key: 'status', label: 'Status', render: (row) => <Status value={row.status} /> },
      { key: 'createdAt', label: 'Requested', render: (row) => displayDate(row.createdAt) },
    ],
  },
  statement: {
    path: '/vendor/invoices-statements',
    tab: 'Statements',
    title: 'Invoices & Statements',
    description: 'Statement entries for your ledger, with a CSV download.',
    cardTitle: 'Statement entries',
    icon: FileText,
    empty: { icon: FileText, title: 'No statement entries', description: 'Ledger entries for this period will appear here.' },
    columns: [
      { key: 'date', label: 'Date', render: (row) => displayDate(row.date) },
      { key: 'description', label: 'Description', render: (row) => describe(row) },
      { key: 'gross', label: 'Gross', render: (row) => money(row.gross) },
      { key: 'commission', label: 'Commission', render: (row) => money(row.commission) },
      { key: 'availableBalance', label: 'Available balance', render: (row) => money(row.availableBalance) },
    ],
  },
  commission: {
    path: '/vendor/commission-details',
    tab: 'Commission',
    title: 'Commission Details',
    description: 'Platform commission taken from each booking ledger entry.',
    cardTitle: 'Commission details',
    icon: Percent,
    empty: { icon: Percent, title: 'No commission entries', description: 'Commission details will appear after booking ledger activity.' },
    columns: [
      { key: 'createdAt', label: 'Date', render: (row) => displayDate(row.createdAt) },
      { key: 'description', label: 'Booking', render: (row) => describe(row) },
      { key: 'grossAmount', label: 'Gross', render: (row) => money(row.grossAmount) },
      { key: 'commissionAmount', label: 'Commission', render: (row) => money(row.commissionAmount) },
      { key: 'availableDelta', label: 'Vendor net change', render: (row) => money(row.availableDelta) },
    ],
  },
};

const tabOrder = ['transactions', 'settlements', 'statement', 'commission'];

export default function FinanceLedgerPage({ view = 'transactions' }) {
  const config = VIEWS[view] || VIEWS.transactions;
  const [searchParams] = useSearchParams();
  const scoped = useWithProperty();
  const propertyId = searchParams.get('propertyId') || '';
  const [page, setPage] = useState(1);
  const [downloading, setDownloading] = useState(false);
  useEffect(() => setPage(1), [propertyId, view]);

  const state = useRemote(() => {
    const scope = propertyId ? { hotelId: propertyId } : {};
    if (view === 'settlements') return vendorService.listPayouts({ page, limit: pageSize });
    if (view === 'statement') return vendorService.financeStatement(scope);
    return vendorService.financeTransactions({ page, limit: pageSize, ...scope });
  }, [view, page, propertyId]);

  const downloadStatement = async () => {
    setDownloading(true);
    try {
      const response = await vendorService.downloadStatementCsv(propertyId ? { hotelId: propertyId } : {});
      const url = URL.createObjectURL(new Blob([response.data], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'hotelupwala-finance-statement.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(extractError(error, 'Could not download your statement.'));
    } finally {
      setDownloading(false);
    }
  };

  // The statement endpoint returns every entry at once, so it is paged here; the others are paged by the server.
  let rows;
  let meta;
  if (view === 'statement') {
    const entries = rowsFrom(state.data?.entries);
    rows = entries.slice((page - 1) * pageSize, page * pageSize);
    meta = { page, total: entries.length, totalPages: Math.max(1, Math.ceil(entries.length / pageSize)) };
  } else {
    rows = rowsFrom(state.data);
    meta = state.data?.meta || {};
  }

  const Icon = config.icon;
  const actions = view === 'statement'
    ? <button type="button" className="v-btn secondary" onClick={downloadStatement} disabled={downloading || state.loading}><ArrowDownToLine size={15} /> {downloading ? 'Preparing…' : 'Download CSV'}</button>
    : view === 'settlements'
      ? <Link className="v-btn" to={scoped('/vendor/earnings')}><Wallet size={15} /> Request a payout</Link>
      : <Link className="v-btn secondary" to={scoped('/vendor/earnings')}><Wallet size={15} /> Earnings overview</Link>;

  return (
    <>
      <PageHeader eyebrow="Revenue & payments" title={config.title} description={config.description} actions={actions} />
      <nav aria-label="Revenue and payments views" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 16 }}>
        {tabOrder.map((key) => (
          <Link
            key={key}
            to={scoped(VIEWS[key].path)}
            className={`v-btn small${key === view ? '' : ' secondary'}`}
            aria-current={key === view ? 'page' : undefined}
          >
            {VIEWS[key].tab}
          </Link>
        ))}
      </nav>
      {state.loading ? <Loading message={`Loading ${config.cardTitle.toLowerCase()}…`} />
        : state.error ? <ErrorBox message={state.error} onRetry={state.reload} />
          : (
            <Card title={`${config.cardTitle}${meta.total !== undefined ? ` (${meta.total})` : ''}`} action={<span className="v-stat-icon"><Icon size={16} /></span>}>
              <Table columns={config.columns} rows={rows} empty={config.empty} />
              <Pager page={page} meta={meta} rowCount={rows.length} pageSize={pageSize} onChange={setPage} />
            </Card>
          )}
    </>
  );
}
