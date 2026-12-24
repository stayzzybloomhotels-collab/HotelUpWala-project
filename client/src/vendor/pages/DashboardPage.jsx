
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  CalendarCheck,
  CalendarDays,
  CircleDollarSign,
  Clock3,
  DoorOpen,
  Hotel,
  Plus,
  RefreshCw,
  Wallet,
} from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { vendorService } from '../../services/vendorService.js';
import { inr } from '../../utils/format.js';
import {
  Card,
  CardBody,
  Table,
  Loading,
  ErrorBox,
  rowsFrom,
  useRemote,
  displayDate,
  useWithProperty,
} from '../components/shared.jsx';

const valueOrDash = (value) => {
  if (value === undefined || value === null || value === '') return '—';
  const number = Number(value);
  return Number.isFinite(number) ? number.toLocaleString('en-IN') : '—';
};

const getPropertyStatus = (property) => {
  if (property.approvalStatus === 'approved' && property.isActive) return 'Active';
  if (property.approvalStatus === 'pending') return 'Pending approval';
  if (property.approvalStatus === 'rejected') return 'Rejected';
  if (property.isActive === false) return 'Inactive';
  return property.approvalStatus || 'Under review';
};

export default function DashboardPage() {
  const [searchParams] = useSearchParams();
  const scoped = useWithProperty();
  const propertyId = searchParams.get('propertyId') || '';
  const [supporting, setSupporting] = useState({ summary: null, transactions: null, hotels: null });
  const [supportingLoading, setSupportingLoading] = useState(true);
  const [supportingError, setSupportingError] = useState('');
  const [supportingRetry, setSupportingRetry] = useState(0);
  const loadSupporting = useCallback(async (signal) => {
    const scope = propertyId ? { hotelId: propertyId } : {};
    const results = await Promise.allSettled([
      vendorService.financeSummary(scope, { signal }),
      vendorService.financeTransactions({ page: 1, limit: 10, ...scope }, { signal }),
      vendorService.listHotels({ page: 1, limit: 50, ...scope }, { signal }),
    ]);
    if (signal.aborted) return;
    setSupportingLoading(false);
    setSupporting({
      summary: results[0].status === 'fulfilled' ? results[0].value : null,
      transactions: results[1].status === 'fulfilled' ? results[1].value : null,
      hotels: results[2].status === 'fulfilled' ? results[2].value : null,
    });
    setSupportingError(results.some((result) => result.status === 'rejected')
      ? 'Some dashboard details could not be loaded.'
      : '');
  }, [propertyId]);

  useEffect(() => {
    const controller = new AbortController();
    setSupportingLoading(true);
    setSupporting({ summary: null, transactions: null, hotels: null });
    loadSupporting(controller.signal);
    return () => controller.abort();
  }, [loadSupporting, supportingRetry]);

  const state = useRemote(async ({ signal }) => {
    const scope = propertyId ? { hotelId: propertyId } : {};
    return vendorService.dashboard(scope, { signal });
  }, [propertyId]);

  const data = state.data || {};
  const summary = supporting.summary || {};
  const hotelList = rowsFrom(supporting.hotels);
  const bookings = rowsFrom(data.recentBookings);

  const activeProperties = hotelList.filter(
    (hotel) => hotel.approvalStatus === 'approved' && hotel.isActive,
  ).length;

  const pendingProperties = hotelList.filter(
    (hotel) => hotel.approvalStatus === 'pending',
  ).length;

  const monthly = data.monthlyRevenue || {};

  const entries = rowsFrom(supporting.transactions)
    .slice()
    .reverse()
    .map((entry) => ({
      date: displayDate(entry.createdAt),
      gross: Number(entry.grossAmount || 0),
      net: Number(entry.pendingDelta || entry.availableDelta || 0),
    }));

  const bookingColumns = [
    {
      key: 'bookingNumber',
      label: 'Booking ID',
      render: (row) => (
        <div className="partner-booking-id">
          <b>{row.bookingNumber || row.id || 'Booking'}</b>
          <span>
            {row.guest?.primary?.name ||
              (row.guest?.masked ? 'Guest hidden until paid' : 'Guest')}
          </span>
        </div>
      ),
    },
    {
      key: 'hotel',
      label: 'Property',
      render: (row) => row.hotelName || row.hotel?.hotelName || '—',
    },
    {
      key: 'checkIn',
      label: 'Check-in',
      render: (row) => displayDate(row.checkIn),
    },
    {
      key: 'bookingStatus',
      label: 'Status',
      render: (row) => (
        <span className={`v-pill ${row.bookingStatus || ''}`}>
          {String(row.bookingStatus || '—').replace(/_/g, ' ')}
        </span>
      ),
    },
  ];

  const today = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="partner-dashboard">
      <div className="partner-dashboard-heading">
        <div>
          <span className="partner-section-label">PARTNER WORKSPACE</span>
          <h1>Business overview</h1>
          <p>Track your properties, reservations and earnings from one place.</p>
          <div className="partner-today">
            <CalendarDays size={14} />
            {today}
          </div>
        </div>

        <div className="partner-heading-actions">
          <button
            type="button"
            className="partner-refresh-btn"
            onClick={() => {
              state.reload();
              setSupportingRetry((current) => current + 1);
            }}
            title="Refresh dashboard"
          >
            <RefreshCw size={15} />
            Refresh
          </button>
          <Link to="/vendor/properties/new" className="partner-primary-btn">
            <Plus size={17} />
            Add property
          </Link>
        </div>
      </div>

      {state.loading && <Loading message="Loading your business overview..." />}
      {state.error && <ErrorBox message={state.error} onRetry={state.reload} />}
      {supportingError && (
        <ErrorBox
          message={supportingError}
          onRetry={() => setSupportingRetry((current) => current + 1)}
        />
      )}

      <section className="partner-welcome-banner">
        <div className="partner-welcome-copy">
          <span>HOTELUPWALA PARTNER</span>
          <h2>Welcome to your business dashboard</h2>
          <p>
            Stay on top of reservations, property activity and your business
            earnings.
          </p>
          <Link to={scoped("/vendor/properties")} className="partner-banner-link">
            Manage your properties <ArrowRight size={15} />
          </Link>
        </div>
        <div className="partner-banner-art" aria-hidden="true">
          <div className="partner-banner-building">
            <Hotel size={62} strokeWidth={1.15} />
          </div>
          <span className="partner-banner-spark partner-spark-one" />
          <span className="partner-banner-spark partner-spark-two" />
        </div>
      </section>

      <div className="partner-section-heading">
        <div>
          <h2>Business performance</h2>
          <p>A snapshot of your business activity.</p>
        </div>
        <Link to={scoped("/vendor/analytics")} className="partner-text-link">
          View analytics <ArrowRight size={14} />
        </Link>
      </div>

      <section className="partner-metric-grid">
        <MetricCard
          icon={Building2}
          label="Total properties"
          value={valueOrDash(data.totalProperties)}
          note={supportingLoading ? 'Loading property status…' : supporting.hotels === null ? 'Property status unavailable' : `${activeProperties} active · ${pendingProperties} pending`}
          tone="blue"
          to="/vendor/properties"
        />
        <MetricCard
          icon={CalendarCheck}
          label="Total bookings"
          value={valueOrDash(data.totalBookings)}
          note="Bookings received to date"
          tone="purple"
          to="/vendor/bookings"
        />
        <MetricCard
          icon={Clock3}
          label="Pending bookings"
          value={valueOrDash(data.pendingBookings)}
          note="Bookings needing attention"
          tone="orange"
          to="/vendor/bookings?status=pending"
        />
        <MetricCard
          icon={CircleDollarSign}
          label="Net earnings this month"
          value={
            monthly.netEarnings === undefined
              ? '—'
              : inr(monthly.netEarnings)
          }
          note={`Available balance: ${summary.availableBalance === undefined ? '—' : inr(summary.availableBalance)}`}
          tone="green"
          to="/vendor/earnings"
        />
      </section>

      <div className="partner-dashboard-main-grid">
        <Card
          title="Revenue activity"
          action={
            <Link to={scoped("/vendor/earnings")} className="partner-text-link">
              Finance details <ArrowRight size={14} />
            </Link>
          }
          className="partner-dashboard-card"
        >
          <CardBody>
            {supportingLoading ? (
              <Loading message="Loading recent revenue activity..." />
            ) : entries.length > 0 ? (
              <div className="partner-chart-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={entries}
                    margin={{ top: 12, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      stroke="#edf1f5"
                      strokeDasharray="4 4"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="date"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#8290a2', fontSize: 10 }}
                    />
                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: '#8290a2', fontSize: 10 }}
                      tickFormatter={(value) =>
                        value >= 1000 ? `₹${Math.round(value / 1000)}k` : `₹${value}`
                      }
                      width={48}
                    />
                    <Tooltip
                      formatter={(value) => inr(value)}
                      contentStyle={{
                        border: '1px solid #e8edf3',
                        borderRadius: 10,
                        fontSize: 12,
                      }}
                    />
                    <Bar
                      dataKey="gross"
                      name="Gross booking"
                      fill="#244d70"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={30}
                    />
                    <Bar
                      dataKey="net"
                      name="Net change"
                      fill="#f28a4b"
                      radius={[5, 5, 0, 0]}
                      maxBarSize={30}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : supporting.transactions === null ? (
              <div className="partner-chart-empty">
                <div><CircleDollarSign size={25} /></div>
                <b>Revenue activity could not be loaded</b>
                <span>Try again to refresh this information.</span>
              </div>
            ) : (
              <div className="partner-chart-empty">
                <div><CircleDollarSign size={25} /></div>
                <b>Revenue activity will appear here</b>
                <span>Once financial entries are available, you can track them here.</span>
              </div>
            )}
          </CardBody>
        </Card>

        <Card title="Today's operations" className="partner-dashboard-card">
          <CardBody>
            <div className="partner-operations-list">
              <OperationRow
                icon={DoorOpen}
                label="Today's check-ins"
                value={valueOrDash(data.todaysCheckIns)}
                tone="blue"
              />
              <OperationRow
                icon={CalendarDays}
                label="Today's check-outs"
                value={valueOrDash(data.todaysCheckOuts)}
                tone="orange"
              />
              <OperationRow
                icon={Hotel}
                label="Rooms available"
                value={
                  data.availableRoomsToday === undefined
                    ? '—'
                    : `${valueOrDash(data.availableRoomsToday)}${
                        data.totalRoomsToday === undefined
                          ? ''
                          : ` / ${valueOrDash(data.totalRoomsToday)}`
                      }`
                }
                tone="green"
              />
            </div>
            <Link to={scoped("/vendor/bookings")} className="partner-operations-link">
              Open reservations <ArrowRight size={14} />
            </Link>
            <Link to={scoped("/vendor/check-in")} className="partner-operations-link">
              Open front desk <ArrowRight size={14} />
            </Link>
          </CardBody>
        </Card>
      </div>

      <div className="partner-dashboard-lower-grid">
        <Card
          title="Recent reservations"
          action={
            <Link to={scoped("/vendor/bookings")} className="partner-text-link">
              View all <ArrowRight size={14} />
            </Link>
          }
          className="partner-dashboard-card"
        >
          {state.loading ? <Loading message="Loading recent reservations..." /> : state.error ? (
            <div className="partner-chart-empty">
              <div><CalendarDays size={25} /></div>
              <b>Reservations could not be loaded</b>
              <span>Try again to refresh this information.</span>
            </div>
          ) : <Table
            columns={bookingColumns}
            rows={bookings.slice(0, 6)}
            empty={{
              icon: CalendarDays,
              title: 'No reservations yet',
              description: 'New guest reservations will appear here.',
            }}
          />}
        </Card>

        <div className="partner-dashboard-side">
          <Card title="Earnings & settlements" className="partner-dashboard-card">
            <CardBody>
              <span className="partner-balance-label">AVAILABLE BALANCE</span>
              <div className="partner-balance-value">
                {summary.availableBalance === undefined
                  ? '—'
                  : inr(summary.availableBalance)}
              </div>
              <div className="partner-balance-divider" />
              <div className="partner-balance-row">
                <span>Pending settlement</span>
                <b>{summary.pendingSettlement === undefined ? '—' : inr(summary.pendingSettlement)}</b>
              </div>
              <div className="partner-balance-row">
                <span>Total net earnings</span>
                <b>{summary.totalNetEarnings === undefined ? '—' : inr(summary.totalNetEarnings)}</b>
              </div>
              <Link to={scoped("/vendor/earnings")} className="partner-full-link">
                View earnings <ArrowRight size={14} />
              </Link>
            </CardBody>
          </Card>

          <Card title="Your properties" className="partner-dashboard-card">
            <CardBody>
              {supportingLoading ? (
                <Loading message="Loading your properties..." />
              ) : supporting.hotels === null ? (
                <div className="partner-property-empty">
                  <Building2 size={22} />
                  <b>Your properties could not be loaded</b>
                  <span>Try again to refresh this information.</span>
                </div>
              ) : hotelList.length > 0 ? (
                <div className="partner-property-list">
                  {hotelList.slice(0, 4).map((property, index) => (
                    <div
                      className="partner-property-row"
                      key={property.id || property._id || index}
                    >
                      <div className="partner-property-icon">
                        <Building2 size={17} />
                      </div>
                      <div className="partner-property-info">
                        <b>
                          {property.hotelName ||
                            property.name ||
                            property.businessName ||
                            'Property'}
                        </b>
                        <span>{getPropertyStatus(property)}</span>
                      </div>
                      <span
                        className={`partner-property-dot ${
                          property.approvalStatus === 'approved' && property.isActive
                            ? 'is-active'
                            : ''
                        }`}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="partner-property-empty">
                  <Building2 size={22} />
                  <b>No properties added</b>
                  <span>Add your first property to get started.</span>
                </div>
              )}
              <Link to={scoped("/vendor/properties")} className="partner-full-link">
                Manage properties <ArrowRight size={14} />
              </Link>
            </CardBody>
          </Card>
        </div>
      </div>

      <section className="partner-quick-actions">
        <div className="partner-section-heading">
          <div>
            <h2>Quick actions</h2>
            <p>Jump directly to frequently used tools.</p>
          </div>
        </div>
        <div className="partner-action-grid">
          <QuickAction
            icon={Plus}
            title="Add property"
            description="Register a new hotel"
            to="/vendor/properties/new"
          />
          <QuickAction
            icon={CalendarDays}
            title="Manage inventory"
            description="Update room availability"
            to="/vendor/inventory"
          />
          <QuickAction
            icon={CalendarCheck}
            title="View bookings"
            description="Manage guest reservations"
            to="/vendor/bookings"
          />
          <QuickAction
            icon={Wallet}
            title="View earnings"
            description="Track payments and settlements"
            to="/vendor/earnings"
          />
        </div>
      </section>
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, note, tone, to }) {
  const scoped = useWithProperty();
  return (
    <Link to={scoped(to)} className="partner-metric-card">
      <div className="partner-metric-top">
        <span>{label}</span>
        <span className={`partner-metric-icon ${tone}`}>
          <Icon size={19} />
        </span>
      </div>
      <strong>{value}</strong>
      <div className="partner-metric-bottom">
        <span>{note}</span>
        <ArrowUpRight size={15} />
      </div>
    </Link>
  );
}

function OperationRow({ icon: Icon, label, value, tone }) {
  return (
    <div className="partner-operation-row">
      <span className={`partner-operation-icon ${tone}`}>
        <Icon size={17} />
      </span>
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

function QuickAction({ icon: Icon, title, description, to }) {
  const scoped = useWithProperty();
  return (
    <Link to={scoped(to)} className="partner-quick-action">
      <span><Icon size={19} /></span>
      <div>
        <b>{title}</b>
        <small>{description}</small>
      </div>
      <ArrowRight size={15} />
    </Link>
  );
}
