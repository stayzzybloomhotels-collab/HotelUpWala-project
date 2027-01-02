import { useEffect, useRef, useState } from 'react';
import { Navigate, useParams, useSearchParams, Link } from 'react-router-dom';
import {
  Building2, CalendarDays, CircleDollarSign, CircleHelp, KeyRound,
  ImagePlus, PackageOpen, Plus, ShieldCheck, Trash2, TrendingUp, UsersRound, X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { vendorService } from '../../services/vendorService.js';
import { publicApi } from '../../services/publicService.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { extractError } from '../../utils/format.js';
import {
  formatPropertyChangeDate, orderPropertyRequests, propertyChangeDiff, summarizePropertyChange,
} from '../../utils/propertyChangeDiff.js';
import {
  Card, CardBody, Empty, ErrorBox, Field, Loading, PageHeader, Status, Table,
  displayDate, money, oneFrom, recordId, rowsFrom, useRemote,
} from '../components/shared.jsx';
import { hotelFrom } from '../utils/hotelResponse.js';

const today = new Date().toISOString().slice(0, 10);
const sameList = (left, right) => left.length === right.length && left.every((value, index) => value === right[index]);

const moduleInfo = {
  'business-overview': { title: 'Business overview', description: 'Live property, booking and earnings summary.', icon: Building2, source: 'dashboard' },
  'property-details': { title: 'Property details', description: 'Review property information and open the editor.', icon: Building2, source: 'hotels' },
  'room-types': { title: 'Room Types & Rooms', description: 'Real room configurations from your properties.', icon: PackageOpen, source: 'room-types' },
  'room-management': { title: 'Room management', description: 'Room types and inventory for your properties.', icon: PackageOpen, source: 'room-types' },
  gallery: { title: 'Photos & Gallery', description: 'Property photos and primary-image status.', icon: Building2, source: 'gallery' },
  amenities: { title: 'Facilities & Rules', description: 'Manage property amenities and guest rules.', icon: Building2, source: 'amenities' },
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
  'roles-permissions': '/vendor/staff-management',
  promotions: '/vendor/promotions',
  'coupons-deals': '/vendor/promotions',
  'guest-feedback': '/vendor/reviews',
  'revenue-reports': '/vendor/analytics?report=revenue',
  'occupancy-reports': '/vendor/analytics?report=occupancy',
  'booking-reports': '/vendor/analytics?report=bookings',
  'property-performance': '/vendor/analytics?report=property',
  'availability-management': '/vendor/inventory',
  'rates-pricing': '/vendor/inventory',
  'rate-plans': '/vendor/inventory',
  'bulk-update': '/vendor/bulk-update',
  'stop-sell': '/vendor/stop-sell',
};

async function propertyDetails(propertyId) {
  const result = await vendorService.listHotels({ page: 1, limit: 50, ...(propertyId ? { hotelId: propertyId } : {}) });
  const hotels = rowsFrom(result);
  return Promise.all(hotels.map(async (hotel) => {
    const detail = await vendorService.getHotel(recordId(hotel));
    return { hotel: hotelFrom(detail), rooms: detail?.rooms || [] };
  }));
}

async function propertyWorkspace(propertyId, withAmenityCatalog) {
  const [propertyResult, amenityResult] = await Promise.all([
    vendorService.listHotels({ page: 1, limit: 50 }),
    withAmenityCatalog ? publicApi.amenities() : Promise.resolve([]),
  ]);
  const hotels = rowsFrom(propertyResult);
  const selected = propertyId
    ? hotels.find((hotel) => recordId(hotel) === propertyId)
    : hotels.length === 1 ? hotels[0] : null;
  const detail = selected ? await vendorService.getHotel(recordId(selected)) : null;
  return {
    hotels,
    selected: detail ? { hotel: hotelFrom(detail), rooms: detail.rooms || [] } : null,
    amenities: rowsFrom(amenityResult),
  };
}

export default function WorkspaceModulePage() {
  const { moduleKey } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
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
    if (info.source === 'gallery' || info.source === 'amenities') return propertyWorkspace(propertyId, info.source === 'amenities');
    if (info.source === 'room-types') return propertyDetails(propertyId);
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

  useEffect(() => {
    if (!propertyId && ['gallery', 'amenities'].includes(moduleKey) && state.data?.hotels?.length === 1) {
      const next = new URLSearchParams(searchParams);
      next.set('propertyId', recordId(state.data.hotels[0]));
      setSearchParams(next, { replace: true });
    }
  }, [moduleKey, propertyId, searchParams, setSearchParams, state.data]);

  const changeProperty = (id) => {
    const next = new URLSearchParams(searchParams);
    if (id) next.set('propertyId', id);
    else next.delete('propertyId');
    setSearchParams(next);
  };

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
  else if (info.source === 'gallery') content = <GalleryEditor data={state.data || {}} propertyId={propertyId} onPropertyChange={changeProperty} reload={state.reload} />;
  else if (info.source === 'amenities') content = <FacilitiesRulesEditor data={state.data || {}} propertyId={propertyId} onPropertyChange={changeProperty} reload={state.reload} />;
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
      {children}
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

function PropertyPicker({ hotels, propertyId, onChange }) {
  if (!hotels.length) return <Card><CardBody><Empty icon={Building2} title="No properties yet" description="Create a property before managing its photos, amenities or rules." /></CardBody></Card>;
  return <Card title="Select property"><CardBody>
    <Field
      label="Property"
      value={propertyId}
      onChange={onChange}
      options={hotels.map((hotel) => ({ value: recordId(hotel), label: `${hotel.hotelName || 'Property'} · ${hotel.approvalStatus || 'draft'}` }))}
    />
  </CardBody></Card>;
}

function PropertyChangeDiffView({ diff }) {
  return <div className="mt-3 grid gap-2">
    {diff.photos.map(({ action, image }, index) => <div key={`${action}-${image.publicId || image.url}-${index}`} className="flex items-center gap-3">
      <img className="h-14 w-20 rounded border border-slate-200 object-cover" src={image.url} alt={`${action} property photo`} />
      <Status value={action} />
    </div>)}
    {diff.amenities.map((item, index) => <div key={`${item.action}-${item.name}-${index}`} className="flex items-center gap-2 text-sm">
      <Status value={item.action} /><span>{item.name}</span>
    </div>)}
    {diff.policies.map(({ label, before, after }) => <div key={label} className="flex flex-wrap items-center gap-2 text-sm">
      <Status value="Changed" /><b>{label}:</b><span>{before ? 'Yes' : 'No'} → {after ? 'Yes' : 'No'}</span>
    </div>)}
    {diff.rules.changed.map(({ before, after }, index) => <div key={`changed-${index}`} className="text-sm">
      <Status value="Changed" /><span className="ml-2">{before} → {after}</span>
    </div>)}
    {diff.rules.added.map((rule, index) => <div key={`added-${index}`} className="flex items-start gap-2 text-sm">
      <Status value="Added" /><span>{rule}</span>
    </div>)}
    {diff.rules.removed.map((rule, index) => <div key={`removed-${index}`} className="flex items-start gap-2 text-sm">
      <Status value="Removed" /><span>{rule}</span>
    </div>)}
  </div>;
}

function PropertyChangeRequests({ hotel, catalog = [], reload, canWithdraw, scope }) {
  const [busyRequest, setBusyRequest] = useState('');
  const operations = scope === 'photos' ? ['add_photos', 'remove_photo'] : ['amenities_rules_update'];
  const requests = orderPropertyRequests((hotel.changeRequests || []).filter((request) => (
    request.entityType === 'property' && operations.includes(request.operation)
  )));
  const allAmenities = [...catalog, ...(hotel.amenities || [])];
  const amenityNames = new Map(allAmenities
    .filter((amenity) => amenity?.name)
    .map((amenity) => [recordId(amenity), amenity.name]));
  if (!requests.length) return null;

  const withdraw = async (requestId) => {
    setBusyRequest(requestId);
    try {
      await vendorService.withdrawHotelChange(recordId(hotel), requestId);
      toast.success('Change request withdrawn.');
      reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusyRequest('');
    }
  };

  return <Card title={scope === 'photos' ? 'Photo change history' : 'Facilities & Rules change history'}>
    <CardBody>
      <div className="grid gap-3">
        {requests.map((request) => {
          const diff = propertyChangeDiff(request, amenityNames);
          const summary = summarizePropertyChange(request, diff);
          const content = <>
            {diff.hasPreviousValues && <PropertyChangeDiffView diff={diff} />}
            {request.rejectionReason && <p className="v-alert error mt-2" role="status">Rejection reason: {request.rejectionReason}</p>}
          </>;
          const meta = <>
              <Status value={request.status} />
              <time className="text-xs text-slate-500">{formatPropertyChangeDate(request.submittedAt)}</time>
              {summary && <span className="text-sm text-slate-700">{summary}</span>}
          </>;
          return request.status === 'pending'
            ? <article key={recordId(request)} className="rounded-lg border border-amber-200 bg-amber-50/40 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">{meta}</div>
                {canWithdraw && <button type="button" className="v-btn secondary small" disabled={busyRequest === recordId(request)} onClick={() => withdraw(recordId(request))}>{busyRequest === recordId(request) ? 'Withdrawing…' : 'Withdraw'}</button>}
              </div>
              {content}
            </article>
            : <details key={recordId(request)} className="rounded-lg border border-slate-200 p-3">
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1">{meta}</summary>
              {content}
            </details>;
        })}
      </div>
    </CardBody>
  </Card>;
}

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const maxImageBytes = 5 * 1024 * 1024;
function GalleryEditor({ data, propertyId, onPropertyChange, reload }) {
  const auth = useAuth('vendor');
  const fileInput = useRef(null);
  const selectedFilesRef = useRef([]);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const hotels = data.hotels || [];
  const hotel = data.selected?.hotel;
  const images = hotel?.images || [];
  const approved = hotel?.approvalStatus === 'approved';
  const editable = ['draft', 'rejected'].includes(hotel?.approvalStatus);
  const isStaff = auth.user?.role === 'vendor_staff';
  const canManage = !isStaff || auth.user?.vendorPermissions?.includes('properties.manage');
  const canRequestApproval = approved && !isStaff;
  const requests = (hotel?.changeRequests || []).filter((request) => request.status === 'pending');
  const pendingRequest = requests[0];
  const canMutate = canManage && !pendingRequest && (editable || canRequestApproval);

  selectedFilesRef.current = selectedFiles;
  useEffect(() => () => selectedFilesRef.current.forEach(({ preview }) => URL.revokeObjectURL(preview)), []);
  const clearSelectedFiles = () => {
    selectedFiles.forEach(({ preview }) => URL.revokeObjectURL(preview));
    setSelectedFiles([]);
  };
  const removeSelectedFile = (preview) => {
    const removed = selectedFiles.find((entry) => entry.preview === preview);
    if (removed) URL.revokeObjectURL(removed.preview);
    setSelectedFiles((current) => current.filter((entry) => entry.preview !== preview));
  };

  const selectFiles = (event) => {
    const files = Array.from(event.target.files || []);
    event.target.value = '';
    const valid = [];
    for (const file of files) {
      if (!imageTypes.has(file.type)) {
        toast.error(`${file.name}: use a JPG, PNG or WebP image.`);
      } else if (file.size > maxImageBytes) {
        toast.error(`${file.name}: image must be 5 MB or smaller.`);
      } else if (selectedFiles.length + valid.length >= 10) {
        toast.error('Upload up to 10 photos at a time.');
        break;
      } else if (images.length + selectedFiles.length + valid.length >= 30) {
        toast.error('A property can have at most 30 photos.');
        break;
      } else {
        valid.push({ file, preview: URL.createObjectURL(file) });
      }
    }
    setSelectedFiles((current) => [...current, ...valid]);
  };

  const upload = async () => {
    if (!selectedFiles.length || !hotel) return;
    setBusy(true);
    setProgress(0);
    try {
      const uploadFiles = selectedFiles.map(({ file }) => file);
      const onUploadProgress = (event) => {
        if (event.total) setProgress(Math.round((event.loaded * 100) / event.total));
      };
      if (approved) {
        await vendorService.requestHotelImageChange(recordId(hotel), uploadFiles, onUploadProgress);
        toast.success('Photo additions submitted for admin approval.');
      } else {
        await vendorService.uploadHotelImages(recordId(hotel), uploadFiles, onUploadProgress);
        toast.success('Photos uploaded.');
      }
      clearSelectedFiles();
      reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
      setProgress(0);
    }
  };

  const removePhoto = async (image) => {
    if (!window.confirm(approved
      ? 'Submit this photo removal to admin for approval? The live listing will remain unchanged until approved.'
      : 'Remove this photo?')) return;
    setBusy(true);
    try {
      await vendorService.deleteHotelImage(recordId(hotel), recordId(image));
      toast.success(approved ? 'Photo removal submitted for approval.' : 'Photo removed.');
      reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  return <>
    <PropertyPicker hotels={hotels} propertyId={propertyId} onChange={onPropertyChange} />
    {hotels.length > 0 && !hotel && <Card><CardBody><Empty icon={Building2} title="Choose a property" description="Select which property's photos you want to manage." /></CardBody></Card>}
    {hotel && <>
      {hotel.approvalStatus === 'pending' && <div className="v-alert">This property is under review. Photos are read-only until review is complete.</div>}
      {!editable && !approved && hotel.approvalStatus !== 'pending' && <div className="v-alert">Photos cannot be changed while this property is suspended or locked.</div>}
      <Card title={`Photos · ${hotel.hotelName}`} action={<span>{images.length}/30</span>}>
        <CardBody>
          {(editable || approved) && !canManage && <div className="v-alert">Your staff role does not have permission to manage property photos.</div>}
          {canMutate && <div className="mb-4 flex flex-wrap items-center gap-2">
            <input ref={fileInput} className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={selectFiles} />
            <button type="button" className="v-btn secondary" onClick={() => fileInput.current?.click()} disabled={busy || images.length + selectedFiles.length >= 30}><ImagePlus size={15} /> Add photos</button>
            <span className="text-xs text-slate-500">Up to 10 photos per upload; 30 photos maximum per property.{approved ? ' Additions require admin approval.' : ''}</span>
          </div>}
          {selectedFiles.length > 0 && <div className="mb-4 rounded-lg border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between gap-2"><b>Selected photos ({selectedFiles.length})</b><button type="button" className="v-btn secondary small" disabled={busy} onClick={clearSelectedFiles}>Clear</button></div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {selectedFiles.map(({ file, preview }) => <div key={`${file.name}-${file.lastModified}`} className="relative min-w-0"><img className="h-28 w-full rounded object-cover" src={preview} alt={file.name} /><button type="button" className="absolute right-1 top-1 rounded-full bg-white p-1" aria-label={`Remove ${file.name} from upload`} disabled={busy} onClick={() => removeSelectedFile(preview)}><X size={14} /></button><span className="block truncate text-xs">{file.name}</span></div>)}
            </div>
            {busy && <div className="mt-2" role="status">Uploading photos: {progress}%<progress className="w-full" max="100" value={progress} /></div>}
            <button type="button" className="v-btn mt-3" disabled={busy} onClick={upload}>{busy ? `Uploading ${progress}%` : approved ? 'Submit photos for approval' : 'Upload photos'}</button>
          </div>}
          {pendingRequest && <div className="v-alert">A change request is awaiting review. You can withdraw it below before submitting another change.</div>}
          {images.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {images.map((image) => <article key={recordId(image)} className="min-w-0 overflow-hidden rounded-lg border border-slate-200">
              <img className="h-36 w-full object-cover" src={image.url} alt={image.alt || hotel.hotelName} />
              <div className="flex items-center justify-between gap-2 p-2"><span className="truncate text-xs capitalize">{image.category || 'photo'}</span>
                {canMutate && <button type="button" className="v-btn secondary small" aria-label={`Delete photo from ${hotel.hotelName}`} disabled={busy || (approved && images.length <= 3)} title={approved && images.length <= 3 ? 'At least 3 photos must remain.' : 'Delete photo'} onClick={() => removePhoto(image)}><Trash2 size={14} /> Delete</button>}
              </div>
            </article>)}
          </div> : <Empty icon={ImagePlus} title="No photos yet" description="Add one or more property photos to build the gallery." />}
          {approved && images.length <= 3 && <p className="mt-3 text-xs text-slate-500">At least 3 photos must remain on an approved property.</p>}
        </CardBody>
      </Card>
      <PropertyChangeRequests hotel={hotel} catalog={data.amenities || []} reload={reload} canWithdraw={!isStaff} scope="photos" />
    </>}
  </>;
}

function FacilitiesRulesEditor({ data, propertyId, onPropertyChange, reload }) {
  const auth = useAuth('vendor');
  const hotel = data.selected?.hotel;
  const hotels = data.hotels || [];
  const catalog = (data.amenities || []).filter((amenity) => ['hotel', 'both', undefined].includes(amenity.group));
  const isStaff = auth.user?.role === 'vendor_staff';
  const canManage = !isStaff || auth.user?.vendorPermissions?.includes('properties.manage');
  const approved = hotel?.approvalStatus === 'approved';
  const editable = ['draft', 'rejected'].includes(hotel?.approvalStatus);
  const [amenities, setAmenities] = useState([]);
  const [idRequired, setIdRequired] = useState(true);
  const [petsAllowed, setPetsAllowed] = useState(false);
  const [smokingAllowed, setSmokingAllowed] = useState(false);
  const [rules, setRules] = useState([]);
  const [newRule, setNewRule] = useState('');
  const [busy, setBusy] = useState(false);
  const pendingRequest = hotel?.changeRequests?.find((request) => request.status === 'pending');
  const canRequestApproval = approved && !isStaff;
  const canSave = canManage && !pendingRequest && (editable || canRequestApproval);
  const catalogIds = new Set(catalog.map(recordId));
  const unavailableAmenities = (hotel?.amenities || []).filter((item) => {
    const id = String(item?._id || item?.id || item);
    return amenities.includes(id) && !catalogIds.has(id);
  });
  const originalAmenities = (hotel?.amenities || []).map((item) => String(item?._id || item?.id || item)).sort();
  const originalRules = hotel?.policies?.other || [];
  const cleanedRules = rules.map((rule) => rule.trim()).filter(Boolean);
  const dirty = !sameList([...amenities].sort(), originalAmenities)
    || idRequired !== (hotel?.policies?.idRequired !== false)
    || petsAllowed !== Boolean(hotel?.policies?.petsAllowed)
    || smokingAllowed !== Boolean(hotel?.policies?.smokingAllowed)
    || !sameList(cleanedRules, originalRules);

  useEffect(() => {
    if (!hotel) return;
    setAmenities((hotel.amenities || []).map((item) => String(item?._id || item?.id || item)));
    setIdRequired(hotel.policies?.idRequired !== false);
    setPetsAllowed(Boolean(hotel.policies?.petsAllowed));
    setSmokingAllowed(Boolean(hotel.policies?.smokingAllowed));
    setRules((hotel.policies?.other || []).slice(0, 15));
  }, [hotel]);

  const toggleAmenity = (id) => setAmenities((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const addRule = () => {
    const value = newRule.trim();
    if (!value) return;
    if (value.length > 200) { toast.error('Each rule can be at most 200 characters.'); return; }
    if (rules.length >= 15) { toast.error('You can add at most 15 rules.'); return; }
    setRules((current) => [...current, value]);
    setNewRule('');
  };
  const save = async () => {
    if (!hotel) return;
    setBusy(true);
    try {
      await vendorService.updateFacilitiesRules(recordId(hotel), {
        amenities,
        policies: { idRequired, petsAllowed, smokingAllowed, other: cleanedRules },
      });
      toast.success(approved ? 'Amenities and rules submitted for admin approval.' : 'Amenities and rules saved.');
      reload();
    } catch (error) {
      toast.error(extractError(error));
    } finally {
      setBusy(false);
    }
  };

  const groups = catalog.reduce((result, amenity) => {
    const type = amenity.type?.trim() || 'General';
    result[type] = [...(result[type] || []), amenity];
    return result;
  }, {});

  return <>
    <PropertyPicker hotels={hotels} propertyId={propertyId} onChange={onPropertyChange} />
    {hotels.length > 0 && !hotel && <Card><CardBody><Empty icon={Building2} title="Choose a property" description="Select which property's amenities and rules you want to manage." /></CardBody></Card>}
    {hotel && <>
      {hotel.approvalStatus === 'pending' && <div className="v-alert">This property is under review. Amenities and rules are read-only until review is complete.</div>}
      {!editable && !approved && hotel.approvalStatus !== 'pending' && <div className="v-alert">Amenities and rules cannot be changed while this property is suspended or locked.</div>}
      {(editable || approved) && !canManage && <div className="v-alert">Your staff role does not have permission to manage property amenities and rules.</div>}
      <Card title={`Amenities · ${hotel.hotelName}`}>
        <CardBody>
          {Object.entries(groups).length ? <div className="grid gap-4 sm:grid-cols-2">
            {Object.entries(groups).map(([type, items]) => <fieldset key={type} className="min-w-0 rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-sm font-semibold">{type}</legend>
              <div className="grid gap-2 sm:grid-cols-2">{items.map((amenity) => {
                const id = recordId(amenity);
                return <label key={id} className="flex min-w-0 items-start gap-2 text-sm"><input type="checkbox" checked={amenities.includes(id)} disabled={!canSave || busy} onChange={() => toggleAmenity(id)} /><span className="break-words">{amenity.name}</span></label>;
              })}</div>
            </fieldset>)}
          </div> : <Empty icon={Building2} title="No amenities available" description="The admin-managed amenity catalogue has no active hotel amenities." />}
          {unavailableAmenities.map((item) => {
            const id = String(item?._id || item?.id || item);
            return <label key={id} className="mt-2 flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked disabled={!canSave || busy} onChange={() => toggleAmenity(id)} />{item.name || `Unavailable amenity (${id})`} <span className="text-xs">Remove this retired amenity to stop using it.</span></label>;
          })}
        </CardBody>
      </Card>
      <Card title={`Facilities & Rules · ${hotel.hotelName}`}>
        <CardBody>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={idRequired} disabled={!canSave || busy} onChange={(event) => setIdRequired(event.target.checked)} />Photo ID required</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={petsAllowed} disabled={!canSave || busy} onChange={(event) => setPetsAllowed(event.target.checked)} />Pets allowed</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={smokingAllowed} disabled={!canSave || busy} onChange={(event) => setSmokingAllowed(event.target.checked)} />Smoking allowed</label>
          </div>
          <section className="mt-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="m-0 text-sm font-semibold">Other rules</h3><span className="text-xs text-slate-500">{rules.length}/15</span></div>
            {rules.map((rule, index) => <div key={`${index}-${rule}`} className="mb-2 flex min-w-0 items-center gap-2">
              <input className="v-input min-w-0 flex-1" maxLength={200} value={rule} disabled={!canSave || busy} onChange={(event) => setRules((current) => current.map((item, i) => i === index ? event.target.value : item))} aria-label={`Rule ${index + 1}`} />
              <button type="button" className="v-btn secondary small" disabled={!canSave || busy} aria-label={`Delete rule ${index + 1}`} onClick={() => setRules((current) => current.filter((_, i) => i !== index))}><Trash2 size={14} /></button>
            </div>)}
            {rules.length < 15 && <div className="flex flex-wrap gap-2">
              <input className="v-input min-w-0 flex-1" maxLength={200} value={newRule} disabled={!canSave || busy} onChange={(event) => setNewRule(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addRule(); } }} placeholder="Add another property rule" aria-label="New property rule" />
              <button type="button" className="v-btn secondary" disabled={!canSave || busy || !newRule.trim()} onClick={addRule}><Plus size={14} /> Add rule</button>
            </div>}
          </section>
          <div className="mt-5 flex flex-wrap items-center gap-2">
            <button type="button" className="v-btn" disabled={!canSave || busy || !dirty} onClick={save}>{busy ? 'Saving…' : approved ? 'Submit for admin approval' : 'Save facilities & rules'}</button>
            {approved && <span className="text-xs text-slate-500">The live listing changes only after admin approval.</span>}
            {pendingRequest && <span className="text-xs text-slate-500">A pending property request must be resolved first.</span>}
          </div>
        </CardBody>
      </Card>
      <PropertyChangeRequests hotel={hotel} catalog={catalog} reload={reload} canWithdraw={!isStaff} scope="facilities" />
    </>}
  </>;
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
