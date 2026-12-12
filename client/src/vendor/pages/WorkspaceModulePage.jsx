import { useParams, Link } from 'react-router-dom';
import {
  Building2, CalendarDays, CircleDollarSign, CircleHelp, KeyRound, PackageOpen,
  ShieldCheck, TrendingUp, UsersRound,
} from 'lucide-react';
import { vendorService } from '../../services/vendorService.js';
import {
  Card, CardBody, Empty, ErrorBox, Loading, PageHeader, Status, Table,
  recordId, rowsFrom, useRemote,
} from '../components/shared.jsx';

const moduleInfo = {
  'business-overview': { title: 'Business overview', description: 'A live summary of properties, bookings and earnings.', icon: Building2, source: 'dashboard' },
  'property-details': { title: 'Property details', description: 'Review and update your property information.', icon: Building2, source: 'hotels' },
  'room-types': { title: 'Room types', description: 'Review room configurations and move to the inventory workspace.', icon: PackageOpen, source: 'hotels' },
  'room-management': { title: 'Room management', description: 'Manage room types and inventory from one workspace.', icon: PackageOpen, source: 'hotels' },
  amenities: { title: 'Facilities & amenities', description: 'Review property facilities and update them through property details.', icon: Building2, source: 'hotels' },
  gallery: { title: 'Photos & gallery', description: 'Review property photos and open the property editor.', icon: Building2, source: 'hotels' },
  policies: { title: 'Policies', description: 'Review property policies and open the property editor.', icon: ShieldCheck, source: 'hotels' },
  documents: { title: 'Property documents', description: 'Open your business profile to review verification documents.', icon: ShieldCheck, source: 'profile' },
  'upcoming-bookings': { title: 'Upcoming bookings', description: 'Reservations with upcoming arrivals.', icon: CalendarDays, source: 'bookings', bookingParams: { todayCheckIn: true } },
  'current-guests': { title: 'Current guests', description: 'Guests currently staying at your properties.', icon: UsersRound, source: 'bookings', bookingParams: { currentlyStaying: true } },
  'completed-stays': { title: 'Completed stays', description: 'Completed guest stays.', icon: CalendarDays, source: 'bookings', bookingParams: { status: 'completed' } },
  'cancelled-bookings': { title: 'Cancelled bookings', description: 'Cancelled reservations and their status.', icon: CalendarDays, source: 'bookings', bookingParams: { status: 'cancelled' } },
  'booking-requests': { title: 'Booking requests', description: 'Reservations awaiting your decision.', icon: CalendarDays, source: 'bookings', bookingParams: { status: 'pending' } },
  'guest-management': { title: 'Guest management', description: 'Guest records associated with reservations.', icon: UsersRound, source: 'bookings' },
  'availability-management': { title: 'Availability management', description: 'Open the inventory calendar to manage room availability.', icon: PackageOpen, source: 'inventory' },
  'rates-pricing': { title: 'Rates & pricing', description: 'Open the inventory calendar to update nightly rates.', icon: CircleDollarSign, source: 'inventory' },
  'rate-plans': { title: 'Rate plans', description: 'Nightly rate plans are managed through the inventory calendar.', icon: CircleDollarSign, source: 'inventory' },
  'minimum-stay': { title: 'Minimum stay', description: 'Minimum stay restrictions are managed through inventory updates.', icon: CalendarDays, source: 'inventory' },
  'maximum-stay': { title: 'Maximum stay', description: 'Maximum stay restrictions are managed through inventory updates.', icon: CalendarDays, source: 'inventory' },
  'stop-sell': { title: 'Stop sell', description: 'Close room inventory for selected dates.', icon: PackageOpen, source: 'inventory' },
  'closed-dates': { title: 'Closed dates', description: 'Close selected dates through the inventory calendar.', icon: CalendarDays, source: 'inventory' },
  'bulk-update': { title: 'Bulk update', description: 'Update availability and pricing across a date range.', icon: PackageOpen, source: 'inventory' },
  'channel-manager': { title: 'Channel manager', description: 'Connection setup status for external distribution channels.', icon: KeyRound, source: 'channels' },
  'ota-connections': { title: 'OTA connections', description: 'Provider credentials and approved API access are required before connection.', icon: KeyRound, source: 'channels' },
  'channel-mapping': { title: 'Channel mapping', description: 'Property, room and rate mappings become available after a provider connection is configured.', icon: KeyRound, source: 'channels' },
  'sync-status': { title: 'Synchronization status', description: 'No provider connection is configured in this workspace.', icon: KeyRound, source: 'channels' },
  'connection-logs': { title: 'Connection logs', description: 'Provider synchronization logs appear after a connection is configured.', icon: KeyRound, source: 'channels' },
  promotions: { title: 'Promotions', description: 'Vendor-funded coupons and offers returned by the live promotions API.', icon: TrendingUp, source: 'promotions' },
  'discount-offers': { title: 'Discount offers', description: 'Active vendor offers and discount campaigns.', icon: TrendingUp, source: 'promotions' },
  coupons: { title: 'Coupons', description: 'Coupon codes created for your properties.', icon: TrendingUp, source: 'promotions' },
  deals: { title: 'Deals', description: 'Current vendor-funded deals and offer validity.', icon: TrendingUp, source: 'promotions' },
  'staff-management': { title: 'Staff management', description: 'Secure staff access is not yet configured for this vendor account.', icon: UsersRound, source: 'staff' },
  'roles-permissions': { title: 'Roles & permissions', description: 'Role-based vendor access requires backend staff and permission setup.', icon: ShieldCheck, source: 'staff' },
};

export default function WorkspaceModulePage() {
  const { moduleKey } = useParams();
  const info = moduleInfo[moduleKey] || {
    title: 'Partner workspace',
    description: 'This workspace module is not configured.',
    icon: CircleHelp,
    source: 'unknown',
  };
  const state = useRemote(() => {
    if (info.source === 'hotels') return vendorService.listHotels({ page: 1, limit: 50 });
    if (info.source === 'bookings') return vendorService.listBookings({ page: 1, limit: 12, ...(info.bookingParams || {}) });
    if (info.source === 'dashboard') return vendorService.dashboard();
    if (info.source === 'promotions') return vendorService.listPromotions({ page: 1, limit: 50 });
    if (info.source === 'inventory') return vendorService.listHotels({ page: 1, limit: 50 });
    return Promise.resolve(null);
  }, [moduleKey]);

  if (state.loading) return <><PageHeader title={info.title} description={info.description} /><Loading /></>;
  if (state.error) return <><PageHeader title={info.title} description={info.description} /><ErrorBox message={state.error} onRetry={state.reload} /></>;

  const Icon = info.icon;
  if (info.source === 'channels') {
    return <ModuleShell info={info} icon={Icon}>
      <Card title="Pending setup">
        <CardBody>
          <div className="v-alert">No OTA provider is connected. Provider credentials and approved API access are required before a connection can be activated.</div>
          <p>HotelUpWala does not claim an integration until provider credentials are configured and synchronization succeeds.</p>
          <Link className="v-btn" to="/vendor/support">Contact partner support</Link>
        </CardBody>
      </Card>
    </ModuleShell>;
  }
  if (info.source === 'staff') {
    return <ModuleShell info={info} icon={Icon}>
      <Card title="Backend setup required">
        <CardBody>
          <div className="v-alert">This module requires secure staff accounts, property-specific access and activity-history endpoints.</div>
          <p>Existing vendor authorization remains unchanged. Staff access will be enabled only after backend authorization is implemented.</p>
          <Link className="v-btn secondary" to="/vendor/profile">Review business profile</Link>
        </CardBody>
      </Card>
    </ModuleShell>;
  }
  if (info.source === 'inventory') {
    const hotels = rowsFrom(state.data);
    return <ModuleShell info={info} icon={Icon}>
      <Card title="Inventory workspace">
        <CardBody>
          <p>Choose a property and update availability, nightly rates or restrictions for a date range.</p>
          <Link className="v-btn" to="/vendor/inventory">Open inventory calendar</Link>
          {hotels.length > 0 && <div style={{ marginTop: 16 }}><Status value={`${hotels.length} properties available`} /></div>}
        </CardBody>
      </Card>
    </ModuleShell>;
  }
  if (info.source === 'hotels') {
    const hotels = rowsFrom(state.data);
    return <ModuleShell info={info} icon={Icon}>
      <Card title="Your properties">
        <Table
          columns={[
            { key: 'hotelName', label: 'Property', render: (row) => <b className="v-table-primary">{row.hotelName}</b> },
            { key: 'approvalStatus', label: 'Approval', render: (row) => <Status value={row.approvalStatus} /> },
            { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/properties/${recordId(row)}`}>Open property</Link> },
          ]}
          rows={hotels}
          empty={{ icon: Building2, title: 'No properties yet', description: 'Create a property to begin managing this module.' }}
        />
      </Card>
    </ModuleShell>;
  }
  if (info.source === 'bookings') {
    const bookings = rowsFrom(state.data);
    return <ModuleShell info={info} icon={Icon}>
      <Card title="Reservations">
        <Table
          columns={[
            { key: 'bookingNumber', label: 'Booking', render: (row) => <b className="v-table-primary">{row.bookingNumber || recordId(row)}</b> },
            { key: 'hotel', label: 'Property', render: (row) => row.hotelName || row.hotel?.hotelName || '—' },
            { key: 'status', label: 'Status', render: (row) => <Status value={row.bookingStatus} /> },
            { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/bookings/${recordId(row)}`}>Details</Link> },
          ]}
          rows={bookings}
          empty={{ icon: CalendarDays, title: 'No matching reservations', description: 'No reservations were returned for this view.' }}
        />
      </Card>
    </ModuleShell>;
  }
  if (info.source === 'dashboard') {
    const dashboard = state.data || {};
    return <ModuleShell info={info} icon={Icon}>
      <div className="v-stat-grid">
        <Stat label="Properties" value={dashboard.totalProperties ?? 0} />
        <Stat label="Bookings" value={dashboard.totalBookings ?? 0} />
        <Stat label="Pending" value={dashboard.pendingBookings ?? 0} />
        <Stat label="Today's check-ins" value={dashboard.todaysCheckIns ?? 0} />
      </div>
      <Link className="v-btn" to="/vendor/dashboard">Open full dashboard</Link>
    </ModuleShell>;
  }
  if (info.source === 'promotions') {
    const promotions = rowsFrom(state.data);
    return <ModuleShell info={info} icon={Icon}>
      <Card title="Live promotions">
        <Table
          columns={[
            { key: 'code', label: 'Code', render: (row) => <b className="v-table-primary">{row.code}</b> },
            { key: 'discount', label: 'Discount', render: (row) => `${row.value}${row.discountType === 'percentage' ? '%' : ' ₹'}` },
            { key: 'validTill', label: 'Valid until', render: (row) => row.validTill ? new Date(row.validTill).toLocaleDateString('en-IN') : 'No expiry' },
            { key: 'active', label: 'Status', render: (row) => <Status value={row.active ? 'active' : 'inactive'} /> },
          ]}
          rows={promotions}
          empty={{ icon: TrendingUp, title: 'No promotions yet', description: 'Promotions created for your vendor account will appear here.' }}
        />
      </Card>
    </ModuleShell>;
  }
  return <ModuleShell info={info} icon={Icon}><Empty icon={Icon} title={info.title} description={info.description} /></ModuleShell>;
}

function ModuleShell({ info, icon: Icon, children }) {
  return <>
    <PageHeader
      eyebrow="Partner workspace"
      title={info.title}
      description={info.description}
      actions={<span className="v-stat-icon"><Icon size={18} /></span>}
    />
    <div className="v-grid-two">
      <div>{children}</div>
      <Card title="Quick actions">
        <CardBody>
          <div style={{ display: 'grid', gap: 10 }}>
            <Link className="v-btn secondary" to="/vendor/properties"><Building2 size={15} /> Properties</Link>
            <Link className="v-btn secondary" to="/vendor/inventory"><PackageOpen size={15} /> Inventory</Link>
            <Link className="v-btn secondary" to="/vendor/bookings"><CalendarDays size={15} /> Bookings</Link>
            <Link className="v-btn secondary" to="/vendor/earnings"><CircleDollarSign size={15} /> Earnings</Link>
          </div>
        </CardBody>
      </Card>
    </div>
  </>;
}

function Stat({ label, value }) {
  return <div className="v-stat"><div className="v-stat-top">{label}</div><div className="v-stat-value">{value}</div></div>;
}
