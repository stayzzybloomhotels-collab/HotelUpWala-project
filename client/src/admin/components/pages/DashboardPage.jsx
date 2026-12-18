import { useCallback, useEffect, useMemo, useState } from 'react';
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

function Kpi({ to, icon: Icon, label, value, hint, tone = 'neutral', attention }) {
  return (
    <Link to={to} className={`admin-kpi${attention ? ' attention' : ''}`}>
      <span className={`admin-kpi-icon tone-${tone}`}><Icon size={17} /></span>
      <span className="admin-kpi-label">{label}</span>
      <strong className="admin-kpi-value">{value}</strong>
      {hint && <small className="admin-kpi-hint">{hint}</small>}
    </Link>
  );
}

function Section({ title, to, linkLabel = 'View all', children, className = '' }) {
  return (
    <section className={`admin-panel admin-section ${className}`}>
      <header className="admin-section-head">
        <h2>{title}</h2>
        {to && <Link to={to} className="admin-inline-link">{linkLabel} <ArrowRight size={13} /></Link>}
      </header>
      {children}
    </section>
  );
}

function MiniTable({ columns, rows, empty }) {
  if (!rows.length) return <div className="admin-dashboard-empty">{empty}</div>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table admin-table-compact">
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
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const soft = (promise) => promise.catch(() => ({ data: [] }));
      const [dash, bookingsRes, vendorsRes, kycRes, hotelsRes, paymentsRes, revenueRes, auditRes] = await Promise.all([
        adminService.dashboard(),
        soft(adminService.listBookings({ page: 1, limit: 25 })),
        soft(adminService.listVendors({ page: 1, limit: 5 })),
        soft(adminService.listVendors({ page: 1, limit: 5, kycStatus: 'submitted' })),
        soft(adminService.listHotels({ page: 1, limit: 5, status: 'pending' })),
        soft(adminService.listPayments({ page: 1, limit: 5 })),
        adminService.getReport('revenue', {}).catch(() => ({ rows: [] })),
        soft(adminService.listAuditLogs({ page: 1, limit: 6 })),
      ]);
      setData(dash);
      setBookings(getRows(bookingsRes));
      setVendors(getRows(vendorsRes));
      setKycQueue(getRows(kycRes));
      setHotelQueue(getRows(hotelsRes));
      setPayments(getRows(paymentsRes));
      setRevenueSeries(Array.isArray(revenueRes?.rows) ? revenueRes.rows : getRows(revenueRes));
      setAuditItems(getRows(auditRes));
    } catch (err) {
      setError(extractError(err, 'Could not load dashboard metrics.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load, refresh]);

  const statusMix = useMemo(() => {
    const counts = bookings.reduce((acc, booking) => {
      const key = String(booking.bookingStatus || 'unknown').replace(/_/g, ' ');
      acc[key] = (acc[key] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [bookings]);

  if (loading) return <div className="admin-page"><AdminLoading message="Loading dashboard…" /></div>;
  if (error) return <div className="admin-page"><AdminError message={error} onRetry={() => setRefresh((k) => k + 1)} /></div>;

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
    <section className="admin-page">
      <div className="admin-page-heading">
        <div><h1>Business overview</h1><p>Live totals from your marketplace. Figures come straight from the platform; nothing here is estimated.</p></div>
        <div className="admin-heading-actions">
          <button className="admin-button secondary" onClick={() => setRefresh((k) => k + 1)}><RefreshCw size={15} /> Refresh</button>
        </div>
      </div>

      <div className="admin-kpi-grid">
        <Kpi to="/admin/bookings" icon={CalendarCheck} label="Total bookings" value={number(pick(data, 'totalBookings'))} tone="navy" />
        <Kpi to="/admin/reports" icon={CircleDollarSign} label="Total revenue" value={pick(data, 'totalRevenue') === null ? '—' : inr(pick(data, 'totalRevenue'))} hint={pick(data, 'platformCommission') === null ? undefined : `Commission ${inr(pick(data, 'platformCommission'))}`} tone="green" />
        <Kpi to="/admin/hotels" icon={Hotel} label="Active properties" value={number(pick(data, 'activeProperties'))} hint={`${number(pick(data, 'totalHotels'))} listed in total`} tone="navy" />
        <Kpi to="/admin/vendors" icon={Building2} label="Registered partners" value={number(pick(data, 'totalVendors'))} hint={`${number(pick(data, 'approvedVendors'))} approved`} tone="navy" />
        <Kpi to="/admin/customers" icon={Users} label="Registered customers" value={number(pick(data, 'totalCustomers'))} tone="navy" />
        <Kpi to="/admin/vendors" icon={FileCheck2} label="Pending partner reviews" value={number(pendingVendors)} hint="Applications and KYC" tone="amber" attention={Number(pendingVendors) > 0} />
        <Kpi to="/admin/hotels" icon={Clock} label="Pending property approvals" value={number(pendingHotels)} tone="amber" attention={Number(pendingHotels) > 0} />
        <Kpi to="/admin/payouts" icon={Wallet} label="Pending settlements" value={number(pendingPayouts)} hint={pick(data, 'pendingPayouts.amount') === null ? undefined : inr(pick(data, 'pendingPayouts.amount'))} tone="amber" attention={Number(pendingPayouts) > 0} />
      </div>

      <div className="admin-grid-2-1">
        <Section title="Revenue and commission" to="/admin/reports" linkLabel="Open reports">
          {revenueSeries.length ? (
            <div className="admin-chart"><ResponsiveContainer>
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
          {revenueSeries.length ? (
            <div className="admin-chart"><ResponsiveContainer>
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

      <div className="admin-grid-1-2">
        <Section title="Status of latest bookings" to="/admin/bookings">
          {statusMix.length ? (
            <div className="admin-donut">
              <div className="admin-chart admin-chart-sm"><ResponsiveContainer>
                <PieChart>
                  <Pie data={statusMix} dataKey="value" nameKey="name" innerRadius={42} outerRadius={70} paddingAngle={2}>
                    {statusMix.map((entry, index) => <Cell key={entry.name} fill={SLICES[index % SLICES.length]} />)}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer></div>
              <ul className="admin-legend">
                {statusMix.map((entry, index) => <li key={entry.name}><i style={{ background: SLICES[index % SLICES.length] }} />{entry.name}<strong>{entry.value}</strong></li>)}
              </ul>
              <small className="admin-muted">Based on the {bookings.length} most recent bookings.</small>
            </div>
          ) : <AdminEmpty title="No bookings yet" />}
        </Section>

        <Section title="Needs attention">
          {alerts.length ? (
            <ul className="admin-alert-list">
              {alerts.map((alert) => (
                <li key={alert.text}><Link to={alert.to}><AlertTriangle size={16} /><span><strong>{Number(alert.value).toLocaleString('en-IN')}</strong> {alert.text}</span><ArrowRight size={14} /></Link></li>
              ))}
            </ul>
          ) : <AdminEmpty title="You’re all caught up" description="No queues are waiting on you right now." />}
        </Section>
      </div>

      <div className="admin-grid-2">
        <Section title="Recent bookings" to="/admin/bookings">
          <MiniTable empty="No recent booking activity." rows={bookings.slice(0, 6)} columns={[
            { label: 'Booking', render: (b) => b.bookingNumber || '—' },
            { label: 'Customer', render: (b) => b.guest || '—' },
            { label: 'Property', render: (b) => b.hotel || '—' },
            { label: 'Amount', render: (b) => <span className="admin-num">{inr(b.totalAmount ?? 0)}</span> },
            { label: 'Status', render: (b) => <StatusPill value={b.bookingStatus} /> },
          ]} />
        </Section>
        <Section title="Recent transactions" to="/admin/payments">
          <MiniTable empty="No payments recorded yet." rows={payments} columns={[
            { label: 'Payment', render: (p) => p.gatewayPaymentId || p.gatewayOrderId || '—' },
            { label: 'Method', render: (p) => p.paymentMethod || '—' },
            { label: 'Amount', render: (p) => <span className="admin-num">{inr(p.amount ?? 0)}</span> },
            { label: 'Status', render: (p) => <StatusPill value={p.status} /> },
            { label: 'Date', render: (p) => formatDate(p.createdAt) },
          ]} />
        </Section>
        <Section title="Recent partner registrations" to="/admin/vendors">
          <MiniTable empty="No partners registered yet." rows={vendors} columns={[
            { label: 'Business', render: (v) => v.businessName || '—' },
            { label: 'Owner', render: (v) => v.ownerName || '—' },
            { label: 'KYC', render: (v) => <StatusPill value={v.kycStatus} /> },
            { label: 'Status', render: (v) => <StatusPill value={v.approvalStatus} /> },
            { label: 'Joined', render: (v) => formatDate(v.createdAt) },
          ]} />
        </Section>
        <Section title="Pending KYC applications" to="/admin/vendors">
          <MiniTable empty="No KYC submissions waiting." rows={kycQueue} columns={[
            { label: 'Business', render: (v) => v.businessName || '—' },
            { label: 'Owner', render: (v) => v.ownerName || '—' },
            { label: 'Phone', render: (v) => v.businessMobile || '—' },
            { label: 'Submitted', render: (v) => formatDate(v.updatedAt || v.createdAt) },
          ]} />
        </Section>
        <Section title="Pending property approvals" to="/admin/hotels">
          <MiniTable empty="No properties waiting for approval." rows={hotelQueue} columns={[
            { label: 'Property', render: (h) => h.hotelName || '—' },
            { label: 'City', render: (h) => h.cityKey || '—' },
            { label: 'Partner', render: (h) => h.vendorId?.businessName || '—' },
            { label: 'Status', render: (h) => <StatusPill value={h.approvalStatus} /> },
          ]} />
        </Section>
        <Section title="Recent admin activity" to="/admin/audit" linkLabel="Activity log">
          <MiniTable empty="No audit entries recorded yet." rows={auditItems} columns={[
            { label: 'Action', render: (l) => l.action || '—' },
            { label: 'Administrator', render: (l) => l.actorId?.name || 'System' },
            { label: 'When', render: (l) => formatDateTime(l.createdAt) },
          ]} />
        </Section>
      </div>
    </section>
  );
}
