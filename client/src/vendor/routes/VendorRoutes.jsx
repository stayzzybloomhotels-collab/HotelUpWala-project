import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { ProtectedRoute } from '../../app/routes/ProtectedRoute.jsx';
import NotFoundPage from '../../app/NotFoundPage.jsx';
import BookingsPage from '../pages/BookingsPage.jsx';
import { BookingDetailPage } from '../pages/BookingDetailPage.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import AnalyticsPage from '../pages/AnalyticsPage.jsx';
import AccountSettingsPage from '../pages/AccountSettingsPage.jsx';
import EarningsPage from '../pages/EarningsPage.jsx';
import FinanceLedgerPage from '../pages/FinanceLedgerPage.jsx';
import FrontDeskPage from '../pages/FrontDeskPage.jsx';
import HelpCentrePage from '../pages/HelpCentrePage.jsx';
import InventoryPage from '../pages/InventoryPage.jsx';
import NotificationsPage from '../pages/NotificationsPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';
import PromotionsPage from '../pages/PromotionsPage.jsx';
import PropertiesPage from '../pages/PropertiesPage.jsx';
import { PropertyDetailPage } from '../pages/PropertyDetailPage.jsx';
import { PropertyFormPage } from '../pages/PropertyFormPage.jsx';
import ReviewsPage from '../pages/ReviewsPage.jsx';
import RoomsPage from '../pages/RoomsPage.jsx';
import SupportPage from '../pages/SupportPage.jsx';
import StaffManagementPage from '../pages/StaffManagementPage.jsx';
import VendorAuthPage from '../pages/VendorAuthPage.jsx';
import WorkspaceModulePage from '../pages/WorkspaceModulePage.jsx';
import VendorLayout, { VendorOnlyLayout } from '../layouts/VendorLayout.jsx';

function VendorRedirect({ to }) {
  const location = useLocation();
  const target = new URL(to, 'https://hotelupwala.local');
  const propertyId = new URLSearchParams(location.search).get('propertyId');
  if (propertyId) target.searchParams.set('propertyId', propertyId);
  return <Navigate to={`${target.pathname}${target.search}`} replace />;
}

function InventoryRoute() {
  const [searchParams] = useSearchParams();
  const mode = searchParams.get('mode');
  if (mode === 'bulk') return <VendorRedirect to="/vendor/bulk-update" />;
  if (mode === 'stop-sell') return <VendorRedirect to="/vendor/stop-sell" />;
  if (['availability', 'rates', 'rate-plans'].includes(mode)) return <VendorRedirect to="/vendor/inventory" />;
  return <InventoryPage />;
}

function LegacyQueryRoute({ parameter, value, to, children }) {
  const [searchParams] = useSearchParams();
  return searchParams.get(parameter) === value ? <VendorRedirect to={to} /> : children;
}

const VendorRoutes = [
  { path: '/vendor/login', element: <VendorAuthPage mode="login" /> },
  { path: '/vendor/register', element: <VendorAuthPage mode="register" /> },
  { path: '/vendor/verify-account', element: <VendorAuthPage mode="verify" /> },
  { path: '/vendor/verify-otp', element: <VendorAuthPage mode="verify" /> },
  { path: '/vendor/forgot-password', element: <VendorAuthPage mode="forgot" /> },
  { path: '/vendor/reset-password', element: <VendorAuthPage mode="reset" /> },
  {
    path: '/vendor',
    element: <VendorOnlyLayout />,
    children: [
      {
        element: (
          <ProtectedRoute audience="vendor" loginPath="/vendor/login">
            <VendorLayout />
          </ProtectedRoute>
        ),
        children: [
          { index: true, element: <Navigate to="/vendor/dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'analytics', element: <AnalyticsPage /> },
          { path: 'account-settings', element: <AccountSettingsPage /> },
          { path: 'modules/:moduleKey', element: <WorkspaceModulePage /> },
          { path: 'onboarding', element: <ProfilePage onboarding /> },
          { path: 'hotels', element: <PropertiesPage /> },
          { path: 'properties', element: <PropertiesPage /> },
          { path: 'properties/new', element: <PropertyFormPage /> },
          { path: 'properties/:hotelId/edit', element: <PropertyFormPage /> },
          { path: 'properties/:hotelId/rooms', element: <RoomsPage /> },
          { path: 'properties/:hotelId', element: <PropertyDetailPage /> },
          { path: 'rooms', element: <VendorRedirect to="/vendor/modules/room-types" /> },
          { path: 'inventory', element: <InventoryRoute /> },
          { path: 'bulk-update', element: <InventoryPage mode="bulk" /> },
          { path: 'stop-sell', element: <InventoryPage mode="stop-sell" /> },
          { path: 'bookings', element: <BookingsPage key="all" /> },
          { path: 'bookings/:bookingId', element: <BookingDetailPage /> },
          { path: 'upcoming-bookings', element: <BookingsPage key="upcoming" preset="upcoming" /> },
          { path: 'cancelled-bookings', element: <BookingsPage key="cancelled" preset="cancelled" /> },
          { path: 'check-in', element: <FrontDeskPage key="check-in" mode="check-in" /> },
          { path: 'check-out', element: <FrontDeskPage key="check-out" mode="check-out" /> },
          { path: 'guest-management', element: <FrontDeskPage key="guest-management" mode="guest-management" /> },
          { path: 'earnings', element: <EarningsPage /> },
          { path: 'booking-transactions', element: <FinanceLedgerPage key="transactions" view="transactions" /> },
          { path: 'settlements', element: <FinanceLedgerPage key="settlements" view="settlements" /> },
          { path: 'invoices-statements', element: <FinanceLedgerPage key="statement" view="statement" /> },
          { path: 'commission-details', element: <FinanceLedgerPage key="commission" view="commission" /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'staff-management', element: <StaffManagementPage key="staff" /> },
          { path: 'roles-permissions', element: <VendorRedirect to="/vendor/staff-management" /> },
          { path: 'promotions', element: <LegacyQueryRoute parameter="view" value="coupons-deals" to="/vendor/promotions"><PromotionsPage /></LegacyQueryRoute> },
          { path: 'reviews', element: <LegacyQueryRoute parameter="view" value="feedback" to="/vendor/reviews"><ReviewsPage /></LegacyQueryRoute> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'support', element: <LegacyQueryRoute parameter="view" value="tickets" to="/vendor/support"><SupportPage /></LegacyQueryRoute> },
          { path: 'support/:ticketId', element: <SupportPage /> },
          { path: 'help-centre', element: <HelpCentrePage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export default VendorRoutes;