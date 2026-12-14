import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarCheck2, LogIn, LogOut, UserX, UsersRound } from 'lucide-react';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import {
  Card, CardBody, ErrorBox, Loading, PageHeader, Pager, Status, Table,
  displayDate, recordId, rowsFrom, useRemote,
} from '../components/shared.jsx';
import { istTomorrow } from '../utils/booking.js';

const MODES = {
  'check-in': {
    title: 'Check-in',
    description: 'Arrivals for your properties. Check a guest in on or after the arrival date.',
    icon: LogIn,
    tabs: [
      { key: 'today', label: 'Arriving today', params: () => ({ todayCheckIn: true }) },
      { key: 'upcoming', label: 'Upcoming arrivals', params: () => ({ status: 'confirmed', from: istTomorrow() }) },
    ],
  },
  'check-out': {
    title: 'Check-out',
    description: 'Departures and in-house guests. A guest must be checked in before they can be checked out.',
    icon: LogOut,
    tabs: [
      { key: 'today', label: 'Departing today', params: () => ({ todayCheckOut: true }) },
      { key: 'inhouse', label: 'In-house guests', params: () => ({ currentlyStaying: true }) },
    ],
  },
  'guest-management': {
    title: 'Guest Management',
    description: 'Guests across your reservations. Contact details appear only after a booking is paid.',
    icon: UsersRound,
    tabs: [
      { key: 'inhouse', label: 'In-house', params: () => ({ currentlyStaying: true }) },
      { key: 'arriving', label: 'Arriving today', params: () => ({ todayCheckIn: true }) },
      { key: 'upcoming', label: 'Upcoming', params: () => ({ status: 'confirmed', from: istTomorrow() }) },
      { key: 'completed', label: 'Past stays', params: () => ({ status: 'completed' }) },
    ],
  },
};

function stayState(row) {
  if (row.noShow) return 'no_show';
  if (row.checkedOutAt) return 'checked_out';
  if (row.checkedInAt) return 'checked_in';
  return row.bookingStatus;
}

export default function FrontDeskPage({ mode = 'check-in' }) {
  const config = MODES[mode] || MODES['check-in'];
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get('propertyId') || '';
  const [tabKey, setTabKey] = useState(config.tabs[0].key);
  const [page, setPage] = useState(1);
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState('');

  const tab = config.tabs.find((item) => item.key === tabKey) || config.tabs[0];
  useEffect(() => setPage(1), [propertyId]);
  const state = useRemote(
    () => vendorService.listBookings({
      page,
      limit: 20,
      ...(propertyId ? { hotelId: propertyId } : {}),
      ...(query ? { q: query } : {}),
      ...tab.params(),
    }),
    [mode, tab.key, propertyId, page, query],
  );

  const run = async (row, action) => {
    if (!window.confirm(action.confirm(row))) return;
    const id = recordId(row);
    setBusyId(id);
    try {
      await action.call(id);
      toast.success(action.success);
      state.reload();
    } catch (error) {
      toast.error(extractError(error, 'The action could not be completed.'));
    } finally {
      setBusyId('');
    }
  };

  const actions = {
    checkIn: {
      label: 'Check in', icon: LogIn, success: 'Guest checked in',
      confirm: (row) => `Check in the guest for booking ${row.bookingNumber}?`,
      call: vendorService.checkInBooking,
      enabled: (row) => row.bookingStatus === 'confirmed' && !row.checkedInAt,
    },
    noShow: {
      label: 'No-show', icon: UserX, success: 'Booking marked as no-show', danger: true,
      confirm: (row) => `Mark booking ${row.bookingNumber} as a no-show? The booking will be cancelled and cannot be undone.`,
      call: vendorService.noShowBooking,
      enabled: (row) => row.bookingStatus === 'confirmed' && !row.checkedInAt,
    },
    checkOut: {
      label: 'Check out', icon: LogOut, success: 'Guest checked out',
      confirm: (row) => `Check out the guest for booking ${row.bookingNumber}? The stay will be marked completed.`,
      call: vendorService.checkOutBooking,
      enabled: (row) => row.bookingStatus === 'confirmed' && Boolean(row.checkedInAt) && !row.checkedOutAt,
    },
  };
  const rowActions = mode === 'check-in' ? [actions.checkIn, actions.noShow] : mode === 'check-out' ? [actions.checkOut] : [];

  const columns = [
    {
      key: 'booking', label: 'Booking',
      render: (row) => <><b className="v-table-primary">{row.bookingNumber}</b><span className="v-table-sub">{row.hotelName}</span></>,
    },
    {
      key: 'guest', label: 'Guest',
      render: (row) => (row.guest?.masked
        ? <span className="v-table-sub">Visible after payment</span>
        : <><b className="v-table-primary">{row.guest?.primary?.name || '—'}</b><span className="v-table-sub">{[row.guest?.primary?.mobile, row.guest?.primary?.email].filter(Boolean).join(' · ') || '—'}</span></>),
    },
    {
      key: 'room', label: 'Room',
      render: (row) => `${row.roomName || '—'} × ${row.roomQuantity ?? 1}`,
    },
    {
      key: 'guests', label: 'Guests',
      render: (row) => `${row.adults ?? 0} adult${row.adults === 1 ? '' : 's'}${row.children ? `, ${row.children} child${row.children === 1 ? '' : 'ren'}` : ''}`,
    },
    { key: 'stay', label: 'Stay', render: (row) => `${displayDate(row.checkIn)} → ${displayDate(row.checkOut)}` },
    { key: 'state', label: 'Status', render: (row) => <Status value={stayState(row)} /> },
    {
      key: 'action', label: '',
      render: (row) => (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {rowActions.filter((action) => action.enabled(row)).map((action) => (
            <button
              key={action.label}
              type="button"
              className={`v-btn small${action.danger ? ' secondary' : ''}`}
              disabled={busyId === recordId(row)}
              onClick={() => run(row, action)}
            >
              <action.icon size={14} /> {busyId === recordId(row) ? 'Working…' : action.label}
            </button>
          ))}
          <Link className="v-btn secondary small" to={`/vendor/bookings/${recordId(row)}`}>Details</Link>
        </div>
      ),
    },
  ];

  const rows = rowsFrom(state.data);
  const meta = state.data?.meta || {};

  return (
    <>
      <PageHeader
        eyebrow="Partner workspace"
        title={config.title}
        description={config.description}
        actions={<span className="v-stat-icon"><config.icon size={18} /></span>}
      />
      <Card
        title={`${tab.label}${meta.total !== undefined ? ` (${meta.total})` : ''}`}
        action={(
          <form
            style={{ display: 'flex', gap: 8 }}
            onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(queryInput.trim()); }}
          >
            <input
              className="v-search"
              aria-label="Search by booking number or guest name"
              placeholder="Booking no. or guest name"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              maxLength={100}
            />
            <button className="v-btn secondary small" type="submit">Search</button>
            {query && (
              <button className="v-btn secondary small" type="button" onClick={() => { setQueryInput(''); setQuery(''); setPage(1); }}>Clear</button>
            )}
          </form>
        )}
      >
        <CardBody>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {config.tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                className={`v-btn small${item.key === tab.key ? '' : ' secondary'}`}
                aria-pressed={item.key === tab.key}
                onClick={() => { setTabKey(item.key); setPage(1); }}
              >
                {item.label}
              </button>
            ))}
          </div>
          {state.loading && <Loading message="Loading reservations…" />}
          {!state.loading && state.error && <ErrorBox message={state.error} onRetry={state.reload} />}
          {!state.loading && !state.error && (
            <>
              <Table
                columns={columns}
                rows={rows}
                empty={{
                  icon: CalendarCheck2,
                  title: query ? 'No matching reservations' : 'Nothing to show here',
                  description: query ? 'Try a different booking number or guest name.' : 'No reservations were returned for this view.',
                }}
              />
              <Pager page={page} meta={meta} rowCount={rows.length} pageSize={20} onChange={setPage} />
            </>
          )}
        </CardBody>
      </Card>
    </>
  );
}