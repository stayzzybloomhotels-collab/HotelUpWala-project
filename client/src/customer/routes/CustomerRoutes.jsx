import { ProtectedRoute as GuardedRoute } from '../../app/routes/ProtectedRoute.jsx';
import AccountPage from '../pages/AccountPage.jsx';
import AuthPage from '../pages/AuthPage.jsx';
import { BookingDetailsPage } from '../pages/BookingDetailsPage.jsx';
import { CancellationPage } from '../pages/CancellationPage.jsx';
import { CheckoutPage } from '../pages/CheckoutPage.jsx';
import AboutPage from '../pages/AboutPage.jsx';
import ContactPage from '../pages/ContactPage.jsx';
import ContentPage from '../pages/ContentPage.jsx';
import HomePage from '../pages/HomePage.jsx';
import HotelDetailsPage from '../pages/HotelDetailsPage.jsx';
import OffersPage from '../pages/OffersPage.jsx';
import { MyBookingsPage } from '../pages/MyBookingsPage.jsx';
import { NotificationsPage } from '../pages/NotificationsPage.jsx';
import { PaymentResultPage } from '../pages/PaymentResultPage.jsx';
import { ProfilePage } from '../pages/ProfilePage.jsx';
import { ReviewsPage } from '../pages/ReviewsPage.jsx';
import { RoomSelectionPage } from '../pages/RoomSelectionPage.jsx';
import SearchPage from '../pages/SearchPage.jsx';
import { SupportPage } from '../pages/SupportPage.jsx';
import { WishlistPage } from '../pages/WishlistPage.jsx';
import CustomerLayout from '../layouts/CustomerLayout.jsx';
import { AddressesPage } from '../pages/AddressesPage.jsx';
import VendorAuthPage from '../../vendor/pages/VendorAuthPage.jsx';
import { VENDOR_PORTAL_URL } from '../../utils/constants.js';

const guarded = (element) => <GuardedRoute>{element}</GuardedRoute>;

const CustomerRoutes = [
  {
    path: '/vendor/register',
    element: <VendorAuthPage mode="register" vendorPortalUrl={VENDOR_PORTAL_URL} />,
  },
  {
    path: '/vendor/verify-account',
    element: <VendorAuthPage mode="verify" vendorPortalUrl={VENDOR_PORTAL_URL} />,
  },
  {
    element: <CustomerLayout />,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'hotels', element: <SearchPage /> },
      { path: 'hotels/:idOrSlug', element: <HotelDetailsPage /> },
      { path: 'hotels/:idOrSlug/rooms', element: <RoomSelectionPage /> },
      { path: 'login', element: <AuthPage mode="login" /> },
      { path: 'register', element: <AuthPage mode="register" /> },
      { path: 'verify-account', element: <AuthPage mode="verify" /> },
      { path: 'verify-otp', element: <AuthPage mode="verify" /> },
      { path: 'forgot-password', element: <AuthPage mode="forgot" /> },
      { path: 'reset-password', element: <AuthPage mode="reset" /> },
      { path: 'about', element: <AboutPage /> },
      { path: 'contact', element: <ContactPage /> },
      { path: 'faq', element: <ContentPage type="faq" /> },
      { path: 'offers', element: <OffersPage /> },
      { path: 'privacy-policy', element: <ContentPage type="privacy-policy" /> },
      { path: 'terms-conditions', element: <ContentPage type="terms-conditions" /> },
      { path: 'cancellation-policy', element: <ContentPage type="cancellation-policy" /> },
      { path: 'account', element: guarded(<AccountPage />) },
      { path: 'checkout', element: guarded(<CheckoutPage />) },
      { path: 'payment/result/:bookingId', element: guarded(<PaymentResultPage />) },
      { path: 'booking/success/:bookingId', element: guarded(<PaymentResultPage />) },
      { path: 'bookings', element: guarded(<MyBookingsPage />) },
      { path: 'my-bookings', element: guarded(<MyBookingsPage />) },
      { path: 'bookings/:id/cancel', element: guarded(<CancellationPage />) },
      { path: 'bookings/:id', element: guarded(<BookingDetailsPage />) },
      { path: 'wishlist', element: guarded(<WishlistPage />) },
      { path: 'profile', element: guarded(<ProfilePage />) },
      { path: 'addresses', element: guarded(<AddressesPage />) },
      { path: 'notifications', element: guarded(<NotificationsPage />) },
      { path: 'support', element: guarded(<SupportPage />) },
      { path: 'support/:id', element: guarded(<SupportPage />) },
      { path: 'reviews', element: guarded(<ReviewsPage />) },
    ],
  },
];

export default CustomerRoutes;