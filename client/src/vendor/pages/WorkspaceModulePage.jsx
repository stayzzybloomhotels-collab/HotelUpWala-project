import { useState } from 'react';
import { Navigate, useParams, useSearchParams, Link } from 'react-router-dom';
import {
  Building2, CalendarDays, CircleDollarSign, CircleHelp, KeyRound,
  PackageOpen, ShieldCheck, TrendingUp, UsersRound,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import {
  Card, CardBody, Empty, ErrorBox, Loading, PageHeader, Status, Table,
  displayDate, money, oneFrom, recordId, rowsFrom, useRemote,
} from '../components/shared.jsx';
import { hotelFrom } from '../utils/hotelResponse.js';

const today = new Date().toISOString().slice(0, 10);

const moduleInfo = {
  'business-overview': { title: 'Business overview', description: 'Live property, booking and earnings summary.', icon: Building2, source: 'dashboard' },
  'property-details': { title: 'Property details', description: 'Review property information and open the editor.', icon: Building2, source: 'hotels' },
  'room-types': { title: 'Room Types & Rooms', description: 'Real room configurations from your properties.', icon: PackageOpen, source: 'room-types' },
  'room-management': { title: 'Room management', description: 'Room types and inventory for your properties.', icon: PackageOpen, source: 'room-types' },
  gallery: { title: 'Photos & Gallery', description: 'Property photos and primary-image status.', icon: Building2, source: 'gallery' },
  amenities: { title: 'Facilities & Amenities', description: 'Amenities and facilities configured for each property.', icon: Building2, source: 'amenities' },
  policies: { title: 'Policies & Documents', description: 'Property policies and KYC document status.', icon: ShieldCheck, source: 'policies' },
  documents: { title: 'Property documents', description: 'Verification documents stored on the vendor profile.', icon: ShieldCheck, source: 'profile' },
  'upcoming-bookings': { title: 'Upcoming Bookings', description: 'Confirmed reservations with future check-ins.', icon: CalendarDays, source: 'bookings', bookingParams: { from: today, status: 'confirmed' } },
  'current-guests': { title: 'Current guests', description: 'Guests currently staying at your properties.', icon: UsersRound, source: 'bookings', bookingParams: { currentlyStaying: true } },
  'completed-stays': { title: 'Completed stays', description: 'Completed guest stays.', icon: CalendarDays, source: 'bookings', bookingParams: { status: 'completed' } },
  'cancelled-bookings': { title: 'Cancelled Bookings', description: 'Cancelled reservations and their status.', icon: CalendarDays, source: 'bookings', bookingParams: { status: 'cancelled' } },
  'booking-requests': { title: 'Booking requests', description: 'Reservations awaiting your decision.', icon: CalendarDays, source: 'bookings', bookingParams: { status: 'pending' } },
  'check-in': { title: 'Check-in', description: 'Reservations scheduled to check in today.', icon: CalendarDays, source: 'bookings', bookingParams: { todayCheckIn: true } },
  'check-out': { title: 'Check-out', description: 'Reservations scheduled to check out today.', icon: CalendarDays, source: 'bookings', bookingParams: { todayCheckOut: true } },
  'guest-management': { title: 'Guest Management', description: 'Guest records associated with current reservations.', icon: UsersRound, source: 'bookings' },
  'availability-management': { title: 'Room Availability', description: 'Open the inventory calendar to review room availability.', icon: PackageOpen, source: 'inventory' },
  'rates-pricing': { title: 'Rates & Pricing', description: 'Open the inventory calendar to update nightly rates.', icon: CircleDollarSign, source: 'inventory' },
  'rate-plans': { title: 'Rate Plans', description: 'Maintain the active room rate plan through inventory updates.', icon: CircleDollarSign, source: 'inventory' },
  'minimum-stay': { title: 'Minimum stay', description: 'Minimum stay restrictions are managed through inventory updates.', icon: CalendarDays, source: 'inventory' },
  'maximum-stay': { title: 'Maximum stay', description: 'Maximum stay restrictions are managed through inventory updates.', icon: CalendarDays, source: 'inventory' },
  'stop-sell': { title: 'Stop Sell & Closed Dates', description: 'Close or reopen room inventory for selected dates.', icon: PackageOpen, source: 'inventory' },
  'closed-dates': { title: 'Closed dates', description: 'Close selected dates through the inventory calendar.', icon: CalendarDays, source: 'inventory' },
  'bulk-update': { title: 'Bulk Updates', description: 'Apply availability or rate changes across a date range.', icon: PackageOpen, source: 'inventory' },
  'booking-transactions': { title: 'Booking Transactions', description: 'Vendor ledger entries for booking activity.', icon: CircleDollarSign, source: 'finance-transactions' },
  settlements: { title: 'Settlements', description: 'Payout requests and their current status.', icon: CircleDollarSign, source: 'finance-payouts' },
  'invoices-statements': { title: 'Invoices & Statements', description: 'Statement entries and CSV download for your ledger.', icon: CircleDollarSign, source: 'finance-statement' },
  'commission-details': { title: 'Commission Details', description: 'Commission amounts from real booking ledger entries.', icon: CircleDollarSign, source: 'finance-commission' },
  promotions: { title: 'Offers & Promotions', description: 'Vendor-funded promotions returned by the live API.', icon: TrendingUp, source: 'promotions' },
  'discount-offers': { title: 'Discount offers', description: 'Active vendor-funded offers.', icon: TrendingUp, source: 'promotions' },
  coupons: { title: 'Coupons', description: 'Coupon codes created for your properties.', icon: TrendingUp, source: 'promotions' },
  deals: { title: 'Deals', description: 'Current vendor-funded deals and validity.', icon: TrendingUp, source: 'promotions' },
  'coupons-deals': { title: 'Coupons & Deals', description: 'Vendor-funded coupon and deal campaigns.', icon: TrendingUp, source: 'promotions' },
  'guest-feedback': { title: 'Guest Feedback', description: 'Guest reviews and existing vendor replies.', icon: UsersRound, source: 'reviews' },
  'revenue-reports': { title: 'Revenue Reports', description: 'Revenue, ADR and RevPAR from the analytics API.', icon: CircleDollarSign, source: 'analytics', report: 'revenue' },
  'occupancy-reports': { title: 'Occupancy Reports', description: 'Occupied and available room nights.', icon: CircleDollarSign, source: 'analytics', report: 'occupancy' },
  'booking-reports': { title: 'Booking Reports', description: 'Paid bookings and cancellations.', icon: CalendarDays, source: 'analytics', report: 'bookings' },
  'property-performance': { title: 'Property Performance', description: 'Property-wise bookings, occupancy and earnings.', icon: Building2, source: 'analytics', report: 'property' },
  'staff-management': { title: 'Staff Management', description: 'Vendor staff access is not supported by the current backend.', icon: UsersRound, source: 'staff' },
  'roles-permissions': { title: 'Roles & Permissions', description: 'Role-based vendor access is not supported by the current backend.', icon: ShieldCheck, source: 'staff' },
  'help-centre': { title: 'Help Centre', description: 'Use the real support workflow for account and property help.', icon: CircleHelp, source: 'help' },
  'channel-manager': { title: 'Channel manager', description: 'No OTA provider connection is configured.', icon: KeyRound, source: 'channels' },
  'ota-connections': { title: 'OTA connections', description: 'Provider credentials are administered outside the partner portal.', icon: KeyRound, source: 'channels' },
  'channel-mapping': { title: 'Channel mapping', description: 'Mapping is unavailable until an approved provider connection exists.', icon: KeyRound, source: 'channels' },
  'sync-status': { title: 'Synchronization status', description: 'No provider connection is configured.', icon: KeyRound, source: 'channels' },
  'connection-logs': { title: 'Connection logs', description: 'No provider synchronization logs exist.', icon: KeyRound, source: 'channels' },
};

// Modules that now have their own full page. Old /vendor/modules/<key> links (bookmarks, emails)
// are forwarded there, keeping the selected property.
const dedicatedPages = {
  'upcoming-bookings': '/vendor/upcoming-bookings',
  'cancelled-bookings': '/vendor/cancelled-bookings',
  'check-in': '/vendor/check-in',
  'check-out': '/vendor/check-out',
  'guest-management': '/vendor/guest-management',
  'booking-transactions': '/vendor/booking-transactions',
  settlements: '/vendor/settlements',
  'invoices-statements': '/vendor/invoices-statements',
  'commission-details': '/vendor/commission-details',
  'help-centre': '/vendor/help-centre',
  'staff-management': '/vendor/staff-management',
  'roles-permissions': '/vendor/roles-permissions',
  promotions: '/vendor/promotions',
  'coupons-deals': '/vendor/promotions?view=coupons-deals',
  'guest-feedback': '/vendor/reviews?view=feedback',
  'revenue-reports': '/vendor/analytics?report=revenue',
  'occupancy-reports': '/vendor/analytics?report=occupancy',
  'booking-reports': '/vendor/analytics?report=bookings',
  'property-performance': '/vendor/analytics?report=property',
  'availability-management': '/vendor/inventory?mode=availability',
  'rates-pricing': '/vendor/inventory?mode=rates',
  'rate-plans': '/vendor/inventory?mode=rate-plans',
  'bulk-update': '/vendor/inventory?mode=bulk',
  'stop-sell': '/vendor/inventory?mode=stop-sell',
};

async function propertyDetails(propertyId) {
  const result = await vendorService.listHotels({ page: 1, limit: 50, ...(propertyId ? { hotelId: propertyId } : {}) });
  const hotels = rowsFrom(result);
  return Promise.all(hotels.map(async (hotel) => {
    const detail = await vendorService.getHotel(recordId(hotel));
    return { hotel: hotelFrom(detail), rooms: detail?.rooms || [] };
  }));
}

export default function WorkspaceModulePage() {
  const { moduleKey } = useParams();
  const [searchParams] = useSearchParams();
  const propertyId = searchParams.get('propertyId') || '';
  const info = moduleInfo[moduleKey] || {
    title: 'Partner workspace',
    description: 'This module is not configured.',
    icon: CircleHelp,
    source: 'unknown',
  };
  const [busy, setBusy] = useState(false);
  const redirectTo = dedicatedPages[moduleKey];
  const state = useRemote(async () => {
    if (redirectTo) return null;
    const scope = propertyId ? { hotelId: propertyId } : {};
    if (info.source === 'hotels') return vendorService.listHotels({ page: 1, limit: 50, ...scope });
    if (info.source === 'room-types' || info.source === 'gallery' || info.source === 'amenities') return propertyDetails(propertyId);
    if (info.source === 'policies') {
      const [properties, profile, kyc] = await Promise.all([
        propertyDetails(propertyId),
        vendorService.getProfile(),
        vendorService.kycStatus(),
      ]);
      return { properties, profile, kyc };
    }
    if (info.source === 'bookings') return vendorService.listBookings({ page: 1, limit: 12, ...scope, ...(info.bookingParams || {}) });
    if (info.source === 'dashboard') return vendorService.dashboard(scope);
    if (info.source === 'promotions') return vendorService.listPromotions({ page: 1, limit: 50 });
    if (info.source === 'inventory') return vendorService.listHotels({ page: 1, limit: 50, ...scope });
    if (info.source === 'finance-transactions' || info.source === 'finance-commission') return vendorService.financeTransactions({ page: 1, limit: 12, ...scope });
    if (info.source === 'finance-payouts') return vendorService.listPayouts({ page: 1, limit: 12 });
    if (info.source === 'finance-statement') return vendorService.financeStatement(scope);
    if (info.source === 'reviews') return vendorService.listReviews({ page: 1, limit: 12, ...scope });
    if (info.source === 'analytics') return vendorService.analytics(scope);
    if (info.source === 'profile') {
      const [profile, kyc] = await Promise.all([vendorService.getProfile(), vendorService.kycStatus()]);
      return { profile, kyc };
    }
    return null;
  }, [moduleKey, propertyId]);

  if (redirectTo) {
    const target = new URL(redirectTo, 'https://hotelupwala.local');
    if (propertyId) target.searchParams.set('propertyId', propertyId);
    return <Navigate to={`${target.pathname}${target.search}`} replace />;
  }
  if (state.loading) return <><PageHeader title={info.title} description={info.description} /><Loading /></>;
  if (state.error) return <><PageHeader title={info.title} description={info.description} /><ErrorBox message={state.error} onRetry={state.reload} /></>;

  const Icon = info.icon;
  const downloadStatement = async () => {
    setBusy(true);
    try {
      const response = await vendorService.downloadStatementCsv(propertyId ? { hotelId: propertyId } : {});
      const url = URL.createObjectURL(new Blob([response.data], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'hotelupwala-finance-statement.csv';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  let content;
  if (info.source === 'staff') content = <Unsupported title="Backend setup required" message="Secure staff accounts, assigned-property access and role permissions require backend authorization endpoints." />;
  else if (info.source === 'channels') content = <Unsupported title="External integration unavailable" message="No OTA provider connection exists in this portal. Central provider credentials are managed outside the partner account." />;
  else if (info.source === 'help') content = <HelpCentre />;
  else if (info.source === 'inventory') content = <InventoryContent info={info} properties={rowsFrom(state.data)} />;
  else if (info.source === 'hotels') content = <PropertyTable hotels={rowsFrom(state.data)} />;
  else if (info.source === 'room-types') content = <RoomTypesTable details={state.data || []} />;
  else if (info.source === 'gallery') content = <GalleryTable details={state.data || []} />;
  else if (info.source === 'amenities') content = <AmenitiesTable details={state.data || []} />;
  else if (info.source === 'policies') content = <PoliciesContent data={state.data || {}} />;
  else if (info.source === 'bookings') content = <BookingTable rows={rowsFrom(state.data)} />;
  else if (info.source === 'dashboard') content = <DashboardSummary data={state.data || {}} />;
  else if (info.source === 'promotions') content = <PromotionsTable rows={rowsFrom(state.data)} propertyId={propertyId} />;
  else if (info.source === 'finance-transactions') content = <TransactionsTable rows={rowsFrom(state.data)} />;
  else if (info.source === 'finance-payouts') content = <PayoutTable rows={rowsFrom(state.data)} />;
  else if (info.source === 'finance-statement') content = <StatementTable data={state.data || {}} onDownload={downloadStatement} busy={busy} />;
  else if (info.source === 'finance-commission') content = <CommissionTable rows={rowsFrom(state.data)} />;
  else if (info.source === 'reviews') content = <ReviewsTable rows={rowsFrom(state.data)} />;
  else if (info.source === 'analytics') content = <AnalyticsContent data={state.data || {}} report={info.report} />;
  else if (info.source === 'profile') content = <ProfileSummary data={state.data || {}} />;
  else content = <Empty icon={Icon} title={info.title} description={info.description} />;

  return <ModuleShell info={info} icon={Icon}>{content}</ModuleShell>;
}

function ModuleShell({ info, icon: Icon, children }) {
  return (
    <>
      <PageHeader eyebrow="Partner workspace" title={info.title} description={info.description} actions={<span className="v-stat-icon"><Icon size={18} /></span>} />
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
    </>
  );
}

function Unsupported({ title, message }) {
  return <Card title={title}><CardBody><div className="v-alert">{message}</div><p>Existing vendor authorization remains unchanged. This feature is not enabled without a backend endpoint and authorization model.</p><Link className="v-btn secondary" to="/vendor/support">Contact partner support</Link></CardBody></Card>;
}

function HelpCentre() {
  return <Card title="Partner help topics"><CardBody><div style={{ display: 'grid', gap: 12 }}>
    <HelpTopic title="Property approval" text="Complete business profile and KYC, add required photos and room types, then submit the property for review." />
    <HelpTopic title="Bookings" text="Open All Bookings for filters and details. Confirmed reservations can be checked in, checked out or marked no-show." />
    <HelpTopic title="Inventory" text="Choose a property and room type in Inventory Calendar, then update rates, availability or blocked dates." />
    <HelpTopic title="Payouts" text="Earnings Overview shows available balance. Payout requests require approved KYC and saved bank details." />
    <Link className="v-btn" to="/vendor/support">Create a support ticket</Link>
  </div></CardBody></Card>;
}

function HelpTopic({ title, text }) {
  return <div><b style={{ color: '#26394d', fontSize: 12 }}>{title}</b><p style={{ margin: '4px 0 0', color: '#758396', fontSize: 11 }}>{text}</p></div>;
}

function InventoryContent({ info, properties }) {
  const mode = info.title === 'Room Availability' ? 'availability'
    : info.title === 'Rates & Pricing' ? 'rates'
      : info.title === 'Rate Plans' ? 'rate-plans'
        : info.title === 'Bulk Updates' ? 'bulk'
          : info.title === 'Stop Sell & Closed Dates' ? 'stop-sell' : '';
  return <Card title="Inventory workspace"><CardBody><p>Choose a property and update availability, nightly rates or restrictions for a date range.</p><Link className="v-btn" to={`/vendor/inventory${mode ? `?mode=${mode}` : ''}`}>Open inventory calendar</Link>{properties.length > 0 && <div style={{ marginTop: 16 }}><Status value={`${properties.length} properties available`} /></div>}</CardBody></Card>;
}

function PropertyTable({ hotels }) {
  return <Card title="Your properties"><Table columns={[
    { key: 'hotelName', label: 'Property', render: (row) => <b className="v-table-primary">{row.hotelName}</b> },
    { key: 'approvalStatus', label: 'Approval', render: (row) => <Status value={row.approvalStatus} /> },
    { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/properties/${recordId(row)}`}>Open property</Link> },
  ]} rows={hotels} empty={{ icon: Building2, title: 'No properties yet', description: 'Create a property to begin managing this module.' }} /></Card>;
}

function RoomTypesTable({ details }) {
  const rows = details.flatMap(({ hotel, rooms }) => rooms.map((room) => ({ ...room, propertyName: hotel.hotelName, hotelId: recordId(hotel) })));
  return <Card title="Room types"><Table columns={[
    { key: 'roomName', label: 'Room type', render: (row) => <><b className="v-table-primary">{row.roomName}</b><span className="v-table-sub">{row.propertyName}</span></> },
    { key: 'capacity', label: 'Capacity', render: (row) => `${row.maxAdults ?? 0} adults · ${row.maxGuests ?? 0} guests` },
    { key: 'totalRooms', label: 'Rooms', render: (row) => row.totalRooms ?? 0 },
    { key: 'basePrice', label: 'Base rate', render: (row) => money(row.basePrice) },
    { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/properties/${row.hotelId}/rooms`}>Manage rooms</Link> },
  ]} rows={rows} empty={{ icon: PackageOpen, title: 'No room types', description: 'Add room types from the property room workspace.' }} /></Card>;
}

function GalleryTable({ details }) {
  return <Card title="Property gallery"><Table columns={[
    { key: 'hotelName', label: 'Property', render: (row) => <b className="v-table-primary">{row.hotel.hotelName}</b> },
    { key: 'photos', label: 'Photos', render: (row) => row.hotel.images?.length || 0 },
    { key: 'primary', label: 'Primary photo', render: (row) => row.hotel.images?.find((image) => image.isPrimary)?.alt || 'Not set' },
    { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/properties/${recordId(row.hotel)}`}>Manage gallery</Link> },
  ]} rows={details} empty={{ icon: Building2, title: 'No properties', description: 'Add a property to manage its gallery.' }} /></Card>;
}

function AmenitiesTable({ details }) {
  return <Card title="Facilities & amenities"><Table columns={[
    { key: 'hotelName', label: 'Property', render: (row) => <b className="v-table-primary">{row.hotel.hotelName}</b> },
    { key: 'amenities', label: 'Amenities', render: (row) => (row.hotel.amenities || []).map((item) => item.name || item).join(', ') || 'None configured' },
    { key: 'facilities', label: 'Facilities', render: (row) => (row.hotel.facilities || []).join(', ') || 'None configured' },
    { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/properties/${recordId(row.hotel)}/edit`}>Edit details</Link> },
  ]} rows={details} empty={{ icon: Building2, title: 'No properties', description: 'Add a property to configure facilities.' }} /></Card>;
}

function PoliciesContent({ data }) {
  const properties = data.properties || [];
  const kyc = oneFrom(data.kyc) || {};
  const docs = rowsFrom(kyc.documents);
  return <>
    <Card title="Property policies"><Table columns={[
      { key: 'hotelName', label: 'Property', render: (row) => <b className="v-table-primary">{row.hotel.hotelName}</b> },
      { key: 'checkin', label: 'Check-in / out', render: (row) => `${row.hotel.checkInTime || '14:00'} / ${row.hotel.checkOutTime || '11:00'}` },
      { key: 'cancellation', label: 'Cancellation', render: (row) => row.hotel.cancellationPolicy?.type || 'Not set' },
      { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/properties/${recordId(row.hotel)}/edit`}>Edit policies</Link> },
    ]} rows={properties} empty={{ icon: ShieldCheck, title: 'No property policies', description: 'Property policies appear after a property is created.' }} /></Card>
    <Card title="KYC documents" style={{ marginTop: 16 }}><Table columns={[
      { key: 'type', label: 'Document', render: (row) => row.type },
      { key: 'status', label: 'Status', render: (row) => <Status value={row.status} /> },
    ]} rows={docs} empty={{ icon: ShieldCheck, title: 'No documents', description: 'Upload verification documents from Business Profile.' }} /></Card>
  </>;
}

function BookingTable({ rows }) {
  return <Card title="Reservations"><Table columns={[
    { key: 'bookingNumber', label: 'Booking', render: (row) => <b className="v-table-primary">{row.bookingNumber || recordId(row)}</b> },
    { key: 'hotel', label: 'Property', render: (row) => row.hotelName || row.hotel?.hotelName || '—' },
    { key: 'stay', label: 'Stay', render: (row) => `${displayDate(row.checkIn)} → ${displayDate(row.checkOut)}` },
    { key: 'status', label: 'Status', render: (row) => <Status value={row.bookingStatus} /> },
    { key: 'action', label: '', render: (row) => <Link className="v-btn secondary small" to={`/vendor/bookings/${recordId(row)}`}>Details</Link> },
  ]} rows={rows} empty={{ icon: CalendarDays, title: 'No matching reservations', description: 'No reservations were returned for this view.' }} /></Card>;
}

function DashboardSummary({ data }) {
  return <div className="v-stat-grid">
    <Stat label="Properties" value={data.totalProperties ?? 0} />
    <Stat label="Bookings" value={data.totalBookings ?? 0} />
    <Stat label="Pending" value={data.pendingBookings ?? 0} />
    <Stat label="Check-ins today" value={data.todaysCheckIns ?? 0} />
  </div>;
}

function PromotionsTable({ rows, propertyId }) {
  const filtered = propertyId ? rows.filter((row) => (row.applicableHotels || []).some((hotel) => String(hotel?.id || hotel?._id || hotel) === propertyId)) : rows;
  return <Card title="Live promotions"><Table columns={[
    { key: 'code', label: 'Code', render: (row) => <b className="v-table-primary">{row.code}</b> },
    { key: 'title', label: 'Offer', render: (row) => row.title },
    { key: 'discount', label: 'Discount', render: (row) => `${row.value}${row.discountType === 'percentage' ? '%' : ' ₹'}` },
    { key: 'validTill', label: 'Valid until', render: (row) => row.validTill ? displayDate(row.validTill) : 'No expiry' },
    { key: 'active', label: 'Status', render: (row) => <Status value={row.active === false ? 'inactive' : 'active'} /> },
  ]} rows={filtered} empty={{ icon: TrendingUp, title: 'No promotions', description: 'No vendor-funded offers were returned.' }} /></Card>;
}

function TransactionsTable({ rows }) {
  return <Card title="Booking transactions"><Table columns={[
    { key: 'createdAt', label: 'Date', render: (row) => displayDate(row.createdAt) },
    { key: 'description', label: 'Description', render: (row) => row.description || row.type },
    { key: 'grossAmount', label: 'Gross', render: (row) => money(row.grossAmount) },
    { key: 'availableDelta', label: 'Available change', render: (row) => money(row.availableDelta) },
  ]} rows={rows} empty={{ icon: CircleDollarSign, title: 'No transactions', description: 'Booking ledger entries will appear here.' }} /></Card>;
}

function PayoutTable({ rows }) {
  return <Card title="Settlements"><Table columns={[
    { key: 'payoutNumber', label: 'Payout', render: (row) => row.payoutNumber || recordId(row) },
    { key: 'amount', label: 'Amount', render: (row) => money(row.amount) },
    { key: 'status', label: 'Status', render: (row) => <Status value={row.status} /> },
    { key: 'createdAt', label: 'Requested', render: (row) => displayDate(row.createdAt) },
  ]} rows={rows} empty={{ icon: CircleDollarSign, title: 'No settlements', description: 'Payout requests will appear here.' }} /></Card>;
}

function StatementTable({ data, onDownload, busy }) {
  const entries = rowsFrom(data.entries);
  return <Card title="Statement entries" action={<button className="v-btn secondary small" onClick={onDownload} disabled={busy}>Download CSV</button>}><Table columns={[
    { key: 'date', label: 'Date', render: (row) => displayDate(row.date) },
    { key: 'description', label: 'Description', render: (row) => row.description || row.type },
    { key: 'gross', label: 'Gross', render: (row) => money(row.gross) },
    { key: 'commission', label: 'Commission', render: (row) => money(row.commission) },
    { key: 'availableBalance', label: 'Available balance', render: (row) => money(row.availableBalance) },
  ]} rows={entries} empty={{ icon: CircleDollarSign, title: 'No statement entries', description: 'Ledger entries for this period will appear here.' }} /></Card>;
}

function CommissionTable({ rows }) {
  return <Card title="Commission details"><Table columns={[
    { key: 'createdAt', label: 'Date', render: (row) => displayDate(row.createdAt) },
    { key: 'description', label: 'Booking', render: (row) => row.description || row.type },
    { key: 'grossAmount', label: 'Gross', render: (row) => money(row.grossAmount) },
    { key: 'commissionAmount', label: 'Commission', render: (row) => money(row.commissionAmount) },
    { key: 'availableDelta', label: 'Vendor net change', render: (row) => money(row.availableDelta) },
  ]} rows={rows} empty={{ icon: CircleDollarSign, title: 'No commission entries', description: 'Commission details will appear after booking ledger activity.' }} /></Card>;
}

function ReviewsTable({ rows }) {
  return <Card title="Guest feedback"><Table columns={[
    { key: 'guest', label: 'Guest', render: (row) => row.guest || row.user?.name || 'Guest' },
    { key: 'hotel', label: 'Property', render: (row) => row.hotel || row.hotelName || '—' },
    { key: 'rating', label: 'Rating', render: (row) => `${row.rating ?? 0}/5` },
    { key: 'comment', label: 'Feedback', render: (row) => row.comment || row.title || '—' },
    { key: 'reply', label: 'Vendor reply', render: (row) => row.vendorReply?.text || row.reply?.text || 'Not replied' },
  ]} rows={rows} empty={{ icon: UsersRound, title: 'No guest feedback', description: 'Reviews will appear after guests submit them.' }} /></Card>;
}

function AnalyticsContent({ data, report }) {
  const totals = data.totals || {};
  const performance = data.propertyPerformance || [];
  return <>
    <div className="v-stat-grid">
      {(!report || report === 'revenue') && <Stat label="Gross revenue" value={money(totals.grossRevenue)} />}
      {(!report || report === 'revenue') && <Stat label="ADR" value={money(totals.adr)} />}
      {(!report || report === 'revenue') && <Stat label="RevPAR" value={money(totals.revpar)} />}
      {(!report || report === 'occupancy') && <Stat label="Occupied nights" value={totals.occupiedRoomNights ?? 0} />}
      {(!report || report === 'occupancy') && <Stat label="Available nights" value={totals.availableRoomNights ?? 0} />}
      {(!report || report === 'bookings') && <Stat label="Paid bookings" value={totals.bookings ?? 0} />}
      {(!report || report === 'bookings') && <Stat label="Cancellation rate" value={`${totals.cancellationRate ?? 0}%`} />}
    </div>
    {(!report || report === 'property') && <Card title="Property performance"><Table columns={[
      { key: 'hotelName', label: 'Property', render: (row) => row.hotelName },
      { key: 'bookings', label: 'Bookings', render: (row) => row.bookings ?? 0 },
      { key: 'occupancyRate', label: 'Occupancy', render: (row) => row.occupancyRate === null ? '—' : `${row.occupancyRate}%` },
      { key: 'grossRevenue', label: 'Gross', render: (row) => money(row.grossRevenue) },
      { key: 'netEarnings', label: 'Net', render: (row) => money(row.netEarnings) },
    ]} rows={performance} empty={{ icon: Building2, title: 'No property performance', description: 'Performance appears after paid bookings are recorded.' }} /></Card>}
  </>;
}

function ProfileSummary({ data }) {
  const profile = oneFrom(data.profile) || {};
  const kyc = oneFrom(data.kyc) || {};
  const documents = rowsFrom(kyc.documents);
  return <Card title="Business verification"><CardBody><p><b>Business:</b> {profile.businessName || '—'}</p><p><b>KYC status:</b> <Status value={kyc.kycStatus || 'not_submitted'} /></p><Link className="v-btn" to="/vendor/profile">Open Business Profile</Link>{documents.length > 0 && <p style={{ marginTop: 16 }}>{documents.length} verification document(s) stored.</p>}</CardBody></Card>;
}

function Stat({ label, value }) {
  return <div className="v-stat"><div className="v-stat-top">{label}</div><div className="v-stat-value">{value}</div></div>;
}
