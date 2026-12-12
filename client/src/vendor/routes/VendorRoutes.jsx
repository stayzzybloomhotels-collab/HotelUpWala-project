import { Navigate } from 'react-router-dom';
import { ProtectedRoute } from '../../app/routes/ProtectedRoute.jsx';
import NotFoundPage from '../../app/NotFoundPage.jsx';
import BookingsPage from '../pages/BookingsPage.jsx';
import { BookingDetailPage } from '../pages/BookingDetailPage.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import AnalyticsPage from '../pages/AnalyticsPage.jsx';
import EarningsPage from '../pages/EarningsPage.jsx';
import InventoryPage from '../pages/InventoryPage.jsx';
import NotificationsPage from '../pages/NotificationsPage.jsx';
import ProfilePage from '../pages/ProfilePage.jsx';
import PropertiesPage from '../pages/PropertiesPage.jsx';
import { PropertyDetailPage } from '../pages/PropertyDetailPage.jsx';
import { PropertyFormPage } from '../pages/PropertyFormPage.jsx';
import ReviewsPage from '../pages/ReviewsPage.jsx';
import RoomsPage from '../pages/RoomsPage.jsx';
import SupportPage from '../pages/SupportPage.jsx';
import VendorAuthPage from '../pages/VendorAuthPage.jsx';
import WorkspaceModulePage from '../pages/WorkspaceModulePage.jsx';
import VendorLayout, { VendorOnlyLayout } from '../layouts/VendorLayout.jsx';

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
          { path: 'modules/:moduleKey', element: <WorkspaceModulePage /> },
          { path: 'onboarding', element: <ProfilePage onboarding /> },
          { path: 'hotels', element: <PropertiesPage /> },
          { path: 'properties', element: <PropertiesPage /> },
          { path: 'properties/new', element: <PropertyFormPage /> },
          { path: 'properties/:hotelId/edit', element: <PropertyFormPage /> },
          { path: 'properties/:hotelId/rooms', element: <RoomsPage /> },
          { path: 'properties/:hotelId', element: <PropertyDetailPage /> },
          { path: 'rooms', element: <InventoryPage /> },
          { path: 'inventory', element: <InventoryPage /> },
          { path: 'bookings', element: <BookingsPage /> },
          { path: 'bookings/:bookingId', element: <BookingDetailPage /> },
          { path: 'earnings', element: <EarningsPage /> },
          { path: 'profile', element: <ProfilePage /> },
          { path: 'reviews', element: <ReviewsPage /> },
          { path: 'notifications', element: <NotificationsPage /> },
          { path: 'support', element: <SupportPage /> },
          { path: 'support/:ticketId', element: <SupportPage /> },
          { path: '*', element: <NotFoundPage /> },
        ],
      },
    ],
  },
];

export default VendorRoutes;
