import AdminGate from '../components/AdminGate.jsx';
import AdminLoginPage from '../pages/AdminLoginPage.jsx';
import { AuditPage } from '../pages/AuditPage.jsx';
import { AdminsPage } from '../pages/AdminsPage.jsx';
import { BookingsPage } from '../pages/BookingsPage.jsx';
import { CoveragePage } from '../pages/CoveragePage.jsx';
import { CataloguePage } from '../pages/CataloguePage.jsx';
import { CouponsPage } from '../pages/CouponsPage.jsx';
import { CustomersPage } from '../pages/CustomersPage.jsx';
import DashboardPage from '../pages/DashboardPage.jsx';
import { HotelsPage } from '../pages/HotelsPage.jsx';
import { HomepageManagementPage } from '../pages/HomepageManagementPage.jsx';
import { InboxPage } from '../pages/InboxPage.jsx';
import { InventoryMonitorPage } from '../pages/InventoryMonitorPage.jsx';
import { OTAPage } from '../pages/OTAPage.jsx';
import { LedgerPage } from '../pages/LedgerPage.jsx';
import { PaymentsPage } from '../pages/PaymentsPage.jsx';
import { PayoutsPage } from '../pages/PayoutsPage.jsx';
import ReportsPage from '../pages/ReportsPage.jsx';
import { ReviewsPage } from '../pages/ReviewsPage.jsx';
import SettingsPage from '../pages/SettingsPage.jsx';
import { VendorsPage } from '../pages/VendorsPage.jsx';
import { GoogleHotelsPage } from '../pages/GoogleHotelsPage.jsx';

const AdminRoutes = [
  { path: '/admin/login', element: <AdminLoginPage mode="login" /> },
  { path: '/admin/forgot-password', element: <AdminLoginPage mode="forgot" /> },
  { path: '/admin/reset-password', element: <AdminLoginPage mode="reset" /> },
  {
    path: '/admin',
    element: <AdminGate />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'vendors', element: <VendorsPage /> },
      { path: 'hotels', element: <HotelsPage /> },
      { path: 'customers', element: <CustomersPage /> },
      { path: 'bookings', element: <BookingsPage /> },
      { path: 'payments', element: <PaymentsPage /> },
      { path: 'payouts', element: <PayoutsPage /> },
      { path: 'ledger', element: <LedgerPage /> },
      { path: 'reviews', element: <ReviewsPage /> },
      { path: 'inbox', element: <InboxPage /> },
      { path: 'catalogue', element: <CataloguePage /> },
      { path: 'homepage', element: <HomepageManagementPage /> },
      { path: 'coupons', element: <CouponsPage /> },
      { path: 'settings', element: <SettingsPage /> },
      { path: 'audit', element: <AuditPage /> },
      { path: 'admins', element: <AdminsPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'inventory', element: <InventoryMonitorPage /> },
      { path: 'ota', element: <OTAPage /> },
      { path: 'coverage', element: <CoveragePage /> },
      { path: 'google-hotels', element: <GoogleHotelsPage /> },
    ],
  },
];

export default AdminRoutes;
