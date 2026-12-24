import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, ArrowRight, Building2, CalendarCheck, CircleDollarSign, Clock, FileCheck2, Hotel, RefreshCw, Users, Wallet,
} from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { adminService } from '../../../services/adminService.js';
import { extractError, formatDate, formatDateTime, inr } from '../../../utils/format.js';
import { getRows } from '../utils/adminUtils.js';
import StatusPill from '../components/ui/StatusPill.jsx';
import { AdminEmpty, AdminError, AdminLoading } from '../components/ui/AdminStates.jsx';

const pick = (data, key) => key.split('.').reduce((result, part) => result?.[part], data) ?? null;
const number = (value) => (value === null ? '—' : Number(value).toLocaleString('en-IN'));
const SLICES = ['#142a43', '#fa8736', '#25835d', '#7969a9', '#ad4c4a', '#78889a'];
const SLICE_CLASSES = ['bg-admin-ink', 'bg-admin-accent', 'bg-admin-success', 'bg-admin-purple', 'bg-admin-danger', 'bg-admin-muted'];

function Kpi({ to, icon: Icon, label, value, hint, tone = 'neutral', attention }) {
  return (
    <Link to={to} className={`relative grid grid-cols-[30px_1fr] gap-x-2.5 gap-y-0.5 items-center p-3.5 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] transition-colors duration-150 hover:border-admin-border-strong [&.attention]:border-admin-warning-border [&.attention]:bg-admin-surface-pale max-[640px]:p-3${attention ? ' attention' : ''}`}>
      <span className={`col-start-1 row-start-1 w-7.5 h-7.5 grid place-items-center rounded-[7px] [&.tone-navy]:text-admin-ink [&.tone-navy]:bg-admin-neutral-bg [&.tone-green]:text-admin-success [&.tone-green]:bg-admin-success-bg [&.tone-amber]:text-admin-warning [&.tone-amber]:bg-admin-warning-bg tone-${tone}`}><Icon size={17} /></span>
      <span className="col-start-2 row-start-1 text-admin-muted text-[12.5px] font-medium leading-[1.3]">{label}</span>
      <strong className="col-span-full mt-2 text-admin-ink text-2xl font-[650] tracking-[-.4px] leading-[1.2] tabular-nums max-[640px]:text-xl">{value}</strong>
      {hint && <small className="col-span-full text-admin-muted text-xs">{hint}</small>}
    </Link>
  );
}

function Section({ title, to, linkLabel = 'View all', children, className = '' }) {
  return (
    <section className={`min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] pt-4 px-4.5 pb-3 [&_[data-tw-admin-table-wrap]]:my-0 [&_[data-tw-admin-table-wrap]]:-mx-4.5 [&_[data-tw-admin-table-wrap]]:w-[calc(100%_+_36px)] ${className}`}>
      <header className="flex items-center justify-between gap-3 mb-2.5 [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-sm [&_h2]:font-[650]">
        <h2>{title}</h2>
        {to && <Link to={to} className="inline-flex items-center gap-1.5 text-admin-ink text-[12.5px] font-medium hover:underline">{linkLabel} <ArrowRight size={13} /></Link>}
      </header>
      {children}
    </section>
  );
}

function MiniTable({ columns, rows, empty, loading, failed }) {
  if (loading) return <AdminLoading message="Loading dashboard data…" />;
  if (failed) return <div className="py-5.5 px-2 text-admin-muted text-center">This section could not be loaded.</div>;
  if (!rows.length) return <div className="py-5.5 px-2 text-admin-muted text-center">{empty}</div>;
  return (
    <div className="w-full overflow-x-auto" data-tw-admin-table-wrap="" >
      <table className="w-full border-separate border-spacing-0 text-left [&_th]:py-2.5 [&_th]:px-3.5 [&_th]:border-b [&_th]:border-admin-border [&_th]:text-admin-muted-dark [&_th]:bg-admin-table-header [&_th]:text-[11.5px] [&_th]:font-bold [&_th]:tracking-[.01em] [&_th]:whitespace-nowrap [&_td]:max-w-[300px] [&_td]:overflow-hidden [&_td]:py-3 [&_td]:px-3.5 [&_td]:border-b [&_td]:border-admin-border-muted [&_td]:text-admin-text [&_td]:text-[13px] [&_td]:text-ellipsis [&_td]:whitespace-nowrap [&_td]:align-middle [&_tbody_tr:last-child_td]:border-b-0 [&_tbody_tr:hover_td]:bg-admin-surface-soft [&_th[data-tw-admin-action-cell]]:bg-admin-table-action [&_tbody_tr:hover_td[data-tw-admin-action-cell]]:bg-admin-surface-soft [&_th]:py-2 [&_th]:px-3 [&_td]:py-[9px] [&_td]:px-3">
        <thead><tr>{columns.map((column) => <th key={column.label} scope="col">{column.label}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={row._id || row.id || index}>{columns.map((column) => <td key={column.label}>{column.render(row)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export default function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [kycQueue, setKycQueue] = useState([]);
  const [hotelQueue, setHotelQueue] = useState([]);
  const [payments, setPayments] = useState([]);
  const [revenueSeries, setRevenueSeries] = useState([]);
  const [auditItems, setAuditItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [secondaryLoading, setSecondaryLoading] = useState(true);
  const [error, setError] = useState('');
  const [secondaryError, setSecondaryError] = useState('');
  const [secondaryFailures, setSecondaryFailures] = useState([]);
  const [refresh, setRefresh] = useState(0);
  const activeController = useRef(null);

  const load = useCallback(async () => {
    activeController.current?.abort();
    const controller = new AbortController();
    activeController.current = controller;
    setLoading(true);
    setSecondaryLoading(true);
    setError('');
    setSecondaryError('');
    setSecondaryFailures([]);
    Promise.allSettled([
      adminService.listBookings({ page: 1, limit: 25 }, { signal: controller.signal }),
      adminService.listVendors({ page: 1, limit: 5 }, { signal: controller.signal }),
      adminService.listVendors({ page: 1, limit: 5, kycStatus: 'submitted' }, { signal: controller.signal }),
      adminService.listHotels({ page: 1, limit: 5, status: 'pending' }, { signal: controller.signal }),
      adminService.listPayments({ page: 1, limit: 5 }, { signal: controller.signal }),
      adminService.getReport('revenue', {}, { signal: controller.signal }),
      adminService.listAuditLogs({ page: 1, limit: 6 }, { signal: controller.signal }),
    ]).then((results) => {
      if (controller.signal.aborted) return;
      const [bookingsRes, vendorsRes, kycRes, hotelsRes, paymentsRes, revenueRes, auditRes] = results;
      setSecondaryFailures(results.flatMap((result, index) => result.status === 'rejected' ? [index] : []));
      if (bookingsRes.status === 'fulfilled') setBookings(getRows(bookingsRes.value));
      if (vendorsRes.status === 'fulfilled') setVendors(getRows(vendorsRes.value));
      if (kycRes.status === 'fulfilled') setKycQueue(getRows(kycRes.value));
      if (hotelsRes.status === 'fulfilled') setHotelQueue(getRows(hotelsRes.value));
      if (paymentsRes.status === 'fulfilled') setPayments(getRows(paymentsRes.value));
      if (revenueRes.status === 'fulfilled') {
        setRevenueSeries(Array.isArray(revenueRes.value?.rows) ? revenueRes.value.rows : getRows(revenueRes.value));
      }
      if (auditRes.status === 'fulfilled') setAuditItems(getRows(auditRes.value));
      if (results.some((result) => result.status === 'rejected')) {
        setSecondaryError('Some dashboard sections could not be loaded. Try again to refresh them.');
      }
      setSecondaryLoading(false);
    });

    try {
      const dash = await adminService.dashboard({ signal: controller.signal });
      if (!controller.signal.aborted) setData(dash);
    } catch (err) {
      if (!controller.signal.aborted) setError(extractError(err, 'Could not load dashboard metrics.'));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    return () => activeController.current?.abort();
  }, [load, refresh]);

  const statusMix = useMemo(() => {
    const counts = bookings.reduce((acc, booking) => {
      const key = String(booking.bookingStatus || 'unknown').replace(/_/g, ' ');
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [bookings]);

  const pendingVendors = pick(data, 'pendingVendors');
  const pendingHotels = pick(data, 'pendingHotelApprovals');
  const pendingPayouts = pick(data, 'pendingPayouts.count');
  const outstandingRefunds = pick(data, 'refunds.outstandingCount');

  const alerts = [
    { value: pendingVendors, text: 'partner applications waiting for review', to: '/admin/vendors' },
    { value: pendingHotels, text: 'properties waiting for approval', to: '/admin/hotels' },
    { value: outstandingRefunds, text: 'refunds that are pending, processing or failed', to: '/admin/payments' },
    { value: pendingPayouts, text: 'settlements waiting for approval or payment', to: '/admin/payouts' },
  ].filter((alert) => Number(alert.value) > 0);

  return (
    <section className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5">
      <div className="[&>div:first-child]:min-w-0 [&_[data-tw-admin-eyebrow]+h1]:mt-0 flex items-end justify-between gap-4 flex-wrap [&_h1]:m-0 [&_h1]:text-admin-ink [&_h1]:text-2xl [&_h1]:font-[650] [&_h1]:tracking-[-.35px] [&_h1]:leading-[1.25] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:max-w-[70ch] [&_p]:text-admin-muted [&_p]:text-[13px] max-[640px]:items-start max-[640px]:flex-col max-[640px]:gap-2.5">
        <div><h1>Business overview</h1><p>Live totals from your marketplace. Figures come straight from the platform; nothing here is estimated.</p></div>
        <div className="flex items-center justify-end gap-2 flex-wrap max-[640px]:justify-start">
          <button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" onClick={() => setRefresh((k) => k + 1)} data-tw-admin-button="" ><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>

      {error && <AdminError message={error} onRetry={() => setRefresh((k) => k + 1)} />}
      {secondaryError && <AdminError message={secondaryError} onRetry={() => setRefresh((k) => k + 1)} />}

      <div className="grid grid-cols-[repeat(4,_minmax(0,_1fr))] gap-3 max-[1200px]:grid-cols-2 max-[640px]:gap-2">
        <Kpi to="/admin/bookings" icon={CalendarCheck} label="Total bookings" value={number(pick(data, 'totalBookings'))} tone="navy" />
        <Kpi to="/admin/reports" icon={CircleDollarSign} label="Total revenue" value={pick(data, 'totalRevenue') === null ? '—' : inr(pick(data, 'totalRevenue'))} hint={pick(data, 'platformCommission') === null ? undefined : `Commission ${inr(pick(data, 'platformCommission'))}`} tone="green" />
        <Kpi to="/admin/hotels" icon={Hotel} label="Active properties" value={number(pick(data, 'activeProperties'))} hint={`${number(pick(data, 'totalHotels'))} listed in total`} tone="navy" />
        <Kpi to="/admin/vendors" icon={Building2} label="Registered partners" value={number(pick(data, 'totalVendors'))} hint={`${number(pick(data, 'approvedVendors'))} approved`} tone="navy" />
        <Kpi to="/admin/customers" icon={Users} label="Registered customers" value={number(pick(data, 'totalCustomers'))} tone="navy" />
        <Kpi to="/admin/vendors" icon={FileCheck2} label="Pending partner reviews" value={number(pendingVendors)} hint="Applications and KYC" tone="amber" attention={Number(pendingVendors) > 0} />
        <Kpi to="/admin/hotels" icon={Clock} label="Pending property approvals" value={number(pendingHotels)} tone="amber" attention={Number(pendingHotels) > 0} />
        <Kpi to="/admin/payouts" icon={Wallet} label="Pending settlements" value={number(pendingPayouts)} hint={pick(data, 'pendingPayouts.amount') === null ? undefined : inr(pick(data, 'pendingPayouts.amount'))} tone="amber" attention={Number(pendingPayouts) > 0} />
      </div>

      <div className="grid grid-cols-[minmax(0,_2fr)_minmax(0,_1fr)] gap-4 max-[1200px]:grid-cols-1">
        <Section title="Revenue and commission" to="/admin/reports" linkLabel="Open reports">
          {secondaryLoading ? <AdminLoading message="Loading revenue…" /> : secondaryFailures.includes(5) ? (
            <AdminEmpty title="Revenue data could not be loaded" description="Try again to refresh this section." />
          ) : revenueSeries.length ? (
            <div className="w-full h-[260px]"><ResponsiveContainer>
              <AreaChart data={revenueSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8edf2" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#78889a' }} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis tick={{ fontSize: 12, fill: '#78889a' }} tickLine={false} axisLine={false} width={56} />
                <Tooltip formatter={(value) => inr(value)} />
                <Area type="monotone" dataKey="gross" name="Gross revenue" stroke="#142a43" fill="#142a431f" strokeWidth={2} />
                <Area type="monotone" dataKey="commission" name="Commission" stroke="#fa8736" fill="#fa87362e" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer></div>
          ) : <AdminEmpty title="No paid bookings yet" description="The revenue trend appears once bookings are paid." />}
        </Section>

        <Section title="Bookings per day" to="/admin/bookings">
          {secondaryLoading ? <AdminLoading message="Loading bookings…" /> : secondaryFailures.includes(5) ? (
            <AdminEmpty title="Booking activity could not be loaded" description="Try again to refresh this section." />
          ) : revenueSeries.length ? (
            <div className="w-full h-[260px]"><ResponsiveContainer>
              <BarChart data={revenueSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e8edf2" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#78889a' }} tickLine={false} axisLine={false} minTickGap={24} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#78889a' }} tickLine={false} axisLine={false} />
                <Tooltip />
                <Bar dataKey="bookings" name="Paid bookings" fill="#142a43" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer></div>
          ) : <AdminEmpty title="No bookings to chart" />}
        </Section>
      </div>

      <div className="grid grid-cols-[minmax(0,_1fr)_minmax(0,_2fr)] gap-4 max-[1200px]:grid-cols-1">
        <Section title="Status of latest bookings" to="/admin/bookings">
          {secondaryLoading ? <AdminLoading message="Loading bookings…" /> : secondaryFailures.includes(0) ? (
            <AdminEmpty title="Booking status could not be loaded" description="Try again to refresh this section." />
          ) : statusMix.length ? (
            <div className="grid grid-cols-[170px_1fr] gap-[8px 16px] items-center [&>small]:col-span-full max-[640px]:grid-cols-1">
              <div className="w-full h-[260px] h-[170px]"><ResponsiveContainer>
                <PieChart>
                  <Pie data={statusMix} dataKey="value" nameKey="name" innerRadius={42} outerRadius={70} paddingAngle={2}>
                    {statusMix.map((entry, index) => <Cell key={entry.name} fill={SLICES[index % SLICES.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer></div>
              <ul className="list-none m-0 p-0 flex flex-col gap-2 [&_li]:flex [&_li]:items-center [&_li]:gap-2 [&_li]:text-admin-text [&_li]:capitalize [&_li_i]:w-[9px] [&_li_i]:h-[9px] [&_li_i]:rounded-sm [&_li_strong]:ml-auto [&_li_strong]:text-admin-ink [&_li_strong]:tabular-nums">
                {statusMix.map((entry, index) => <li key={entry.name}><i className={SLICE_CLASSES[index % SLICE_CLASSES.length]} />{entry.name}<strong>{entry.value}</strong></li>)}
              </ul>
              <small className="text-admin-muted">Based on the {bookings.length} most recent bookings.</small>
            </div>
          ) : <AdminEmpty title="No bookings yet" />}
        </Section>

        <Section title="Needs attention">
          {loading ? <AdminLoading message="Loading review queues…" /> : error ? (
            <div className="py-5.5 px-2 text-admin-muted text-center">Queue status is unavailable.</div>
          ) : alerts.length ? (
            <ul className="list-none m-0 p-0 flex flex-col gap-2 [&_a]:flex [&_a]:items-center [&_a]:gap-2.5 [&_a]:py-2.5 [&_a]:px-3 [&_a]:border [&_a]:border-admin-warning-border [&_a]:rounded-md [&_a]:text-admin-warning [&_a]:bg-admin-warning-bg-soft [&_a>span]:flex-1 [&_a>span]:text-admin-text [&_a_strong]:text-admin-ink [&_a:hover]:border-admin-text-amber">
              {alerts.map((alert) => (
                <li key={alert.text}><Link to={alert.to}><AlertTriangle size={16} /><span><strong>{Number(alert.value).toLocaleString('en-IN')}</strong> {alert.text}</span><ArrowRight size={14} /></Link></li>
              ))}
            </ul>
          ) : <AdminEmpty title="You’re all caught up" description="No queues are waiting on you right now." />}
        </Section>
      </div>

      <div className="grid grid-cols-2 gap-4 max-[1200px]:grid-cols-1">
        <Section title="Recent bookings" to="/admin/bookings">
          <MiniTable loading={secondaryLoading} failed={secondaryFailures.includes(0)} empty="No recent booking activity." rows={bookings.slice(0, 6)} columns={[
            { label: 'Booking', render: (b) => b.bookingNumber || '—' },
            { label: 'Customer', render: (b) => b.guest || '—' },
            { label: 'Property', render: (b) => b.hotel || '—' },
            { label: 'Amount', render: (b) => <span className="tabular-nums">{inr(b.totalAmount ?? 0)}</span> },
            { label: 'Status', render: (b) => <StatusPill value={b.bookingStatus} /> },
          ]} />
        </Section>
        <Section title="Recent transactions" to="/admin/payments">
          <MiniTable loading={secondaryLoading} failed={secondaryFailures.includes(4)} empty="No payments recorded yet." rows={payments} columns={[
            { label: 'Payment', render: (p) => p.gatewayPaymentId || p.gatewayOrderId || '—' },
            { label: 'Method', render: (p) => p.paymentMethod || '—' },
            { label: 'Amount', render: (p) => <span className="tabular-nums">{inr(p.amount ?? 0)}</span> },
            { label: 'Status', render: (p) => <StatusPill value={p.status} /> },
            { label: 'Date', render: (p) => formatDate(p.createdAt) },
          ]} />
        </Section>
        <Section title="Recent partner registrations" to="/admin/vendors">
          <MiniTable loading={secondaryLoading} failed={secondaryFailures.includes(1)} empty="No partners registered yet." rows={vendors} columns={[
            { label: 'Business', render: (v) => v.businessName || '—' },
            { label: 'Owner', render: (v) => v.ownerName || '—' },
            { label: 'KYC', render: (v) => <StatusPill value={v.kycStatus} /> },
            { label: 'Status', render: (v) => <StatusPill value={v.approvalStatus} /> },
            { label: 'Joined', render: (v) => formatDate(v.createdAt) },
          ]} />
        </Section>
        <Section title="Pending KYC applications" to="/admin/vendors">
          <MiniTable loading={secondaryLoading} failed={secondaryFailures.includes(2)} empty="No KYC submissions waiting." rows={kycQueue} columns={[
            { label: 'Business', render: (v) => v.businessName || '—' },
            { label: 'Owner', render: (v) => v.ownerName || '—' },
            { label: 'Phone', render: (v) => v.businessMobile || '—' },
            { label: 'Submitted', render: (v) => formatDate(v.updatedAt || v.createdAt) },
          ]} />
        </Section>
        <Section title="Pending property approvals" to="/admin/hotels">
          <MiniTable loading={secondaryLoading} failed={secondaryFailures.includes(3)} empty="No properties waiting for approval." rows={hotelQueue} columns={[
            { label: 'Property', render: (h) => h.hotelName || '—' },
            { label: 'City', render: (h) => h.cityKey || '—' },
            { label: 'Partner', render: (h) => h.vendorId?.businessName || '—' },
            { label: 'Status', render: (h) => <StatusPill value={h.approvalStatus} /> },
          ]} />
        </Section>
        <Section title="Recent admin activity" to="/admin/audit" linkLabel="Activity log">
          <MiniTable loading={secondaryLoading} failed={secondaryFailures.includes(6)} empty="No audit entries recorded yet." rows={auditItems} columns={[
            { label: 'Action', render: (l) => l.action || '—' },
            { label: 'Administrator', render: (l) => l.actorId?.name || 'System' },
            { label: 'When', render: (l) => formatDateTime(l.createdAt) },
          ]} />
        </Section>
      </div>
    </section>
  );
}
