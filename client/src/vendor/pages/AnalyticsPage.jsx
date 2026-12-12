import { useState } from 'react';
import { BarChart3, CalendarDays, CircleDollarSign, Percent, TrendingUp } from 'lucide-react';
import {
  Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { vendorService } from '../../services/vendorService.js';
import { inr } from '../../utils/format.js';
import {
  Card, CardBody, ErrorBox, Field, Loading, PageHeader, Table, money, recordId, rowsFrom,
  useRemote,
} from '../components/shared.jsx';

const periods = [
  { value: '', label: 'All time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'month', label: 'This month' },
];

function dateRange(period) {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (period === 'today') return { from: to, to };
  if (period === '7d') return { from: new Date(now.getTime() - 6 * 86400000).toISOString().slice(0, 10), to };
  if (period === '30d') return { from: new Date(now.getTime() - 29 * 86400000).toISOString().slice(0, 10), to };
  if (period === 'month') return { from: new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10), to };
  return { from: '', to: '' };
}

export default function AnalyticsPage() {
  const [period, setPeriod] = useState('30d');
  const [hotelId, setHotelId] = useState('');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const range = period === 'custom'
    ? { from: customFrom, to: customTo }
    : dateRange(period);
  const params = {
    ...(hotelId ? { hotelId } : {}),
    ...(range.from ? { from: range.from } : {}),
    ...(range.to ? { to: range.to } : {}),
  };
  const state = useRemote(() => vendorService.analytics(params), [hotelId, period, customFrom, customTo]);
  const hotelsState = useRemote(() => vendorService.listHotels({ page: 1, limit: 50 }), []);
  const analytics = state.data || {};
  const totals = analytics.totals || {};
  const properties = rowsFrom(hotelsState.data);
  const trend = analytics.monthlyTrend || [];
  const performance = analytics.propertyPerformance || [];

  const columns = [
    { key: 'hotelName', label: 'Property', render: (row) => <><b className="v-table-primary">{row.hotelName}</b><span className="v-table-sub">{row.city || 'Location unavailable'}</span></> },
    { key: 'bookings', label: 'Bookings', render: (row) => row.bookings ?? 0 },
    { key: 'occupancyRate', label: 'Occupancy', render: (row) => row.occupancyRate === null ? '—' : `${row.occupancyRate}%` },
    { key: 'grossRevenue', label: 'Gross revenue', render: (row) => money(row.grossRevenue) },
    { key: 'netEarnings', label: 'Net earnings', render: (row) => money(row.netEarnings) },
  ];

  return <>
    <PageHeader
      eyebrow="Business intelligence"
      title="Performance analytics"
      description="Real booking, revenue and occupancy metrics calculated from your vendor account."
    />
    <Card title="Reporting filters">
      <CardBody>
        <div className="v-form-grid">
          <Field label="Period" value={period} onChange={setPeriod} options={[...periods, { value: 'custom', label: 'Custom range' }]} />
          <Field label="Property" value={hotelId} onChange={setHotelId} options={properties.map((hotel) => ({ value: recordId(hotel), label: hotel.hotelName || 'Property' }))} />
          {period === 'custom' && <>
            <Field label="From" type="date" value={customFrom} onChange={setCustomFrom} />
            <Field label="To" type="date" value={customTo} onChange={setCustomTo} min={customFrom} />
          </>}
        </div>
      </CardBody>
    </Card>

    {state.loading ? <Loading message="Calculating performance…" /> : state.error ? <ErrorBox message={state.error} onRetry={state.reload} /> : <>
      <div className="v-stat-grid" style={{ marginTop: 16 }}>
        <Stat icon={CalendarDays} label="Paid bookings" value={totals.bookings ?? 0} note="Confirmed and completed stays" />
        <Stat icon={CircleDollarSign} label="Gross revenue" value={money(totals.grossRevenue)} note="Total booking value" />
        <Stat icon={TrendingUp} label="Average daily rate" value={money(totals.adr)} note="Room revenue per occupied night" />
        <Stat icon={Percent} label="Cancellation rate" value={`${totals.cancellationRate ?? 0}%`} note="Cancelled bookings in this period" />
      </div>

      <div className="v-grid-two">
        <Card title="Revenue trend">
          <CardBody>
            {trend.length ? <div style={{ width: '100%', height: 250 }}>
              <ResponsiveContainer>
                <LineChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => inr(value)} />
                  <Line type="monotone" dataKey="revenue" stroke="#f27b35" strokeWidth={3} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div> : <p className="v-alert">No paid booking trend is available for this period.</p>}
          </CardBody>
        </Card>
        <Card title="Booking trend">
          <CardBody>
            {trend.length ? <div style={{ width: '100%', height: 250 }}>
              <ResponsiveContainer>
                <BarChart data={trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef1f5" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="bookings" fill="#14283f" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div> : <p className="v-alert">No booking trend is available for this period.</p>}
          </CardBody>
        </Card>
      </div>

      <Card title="Property performance" style={{ marginTop: 16 }}>
        <Table
          columns={columns}
          rows={performance}
          empty={{ icon: BarChart3, title: 'No property performance', description: 'Performance appears after properties and paid bookings are recorded.' }}
        />
      </Card>
    </>}
  </>;
}

function Stat({ icon: Icon, label, value, note }) {
  return <div className="v-stat">
    <div className="v-stat-top">{label}<span className="v-stat-icon"><Icon size={16} /></span></div>
    <div className="v-stat-value">{value}</div>
    <div className="v-stat-note">{note}</div>
  </div>;
}
