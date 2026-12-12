import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, BarChart3, Building2, CalendarDays, ChevronDown, CircleHelp, KeyRound,
  LayoutDashboard, LogOut, Menu, MessageSquareText, PackageOpen, PanelLeftClose,
  PanelLeftOpen, Percent, ShieldCheck, Star, TrendingUp, UserRound, UsersRound,
  Wallet, X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { engagementService } from '../../services/engagementService.js';
import { extractError } from '../../utils/format.js';
import BrandMark from '../../components/ui/BrandMark.jsx';
import '../../styles/vendor/layout.css';

const navigationGroups = [
  {
    label: 'Overview',
    items: [
      { to: '/vendor/dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { to: '/vendor/modules/business-overview', label: 'Business overview', icon: TrendingUp },
      { to: '/vendor/properties', label: 'My properties', icon: Building2 },
    ],
  },
  {
    label: 'Property management',
    items: [
      { to: '/vendor/modules/property-details', label: 'Property details', icon: Building2 },
      { to: '/vendor/modules/room-types', label: 'Room types', icon: PackageOpen },
      { to: '/vendor/modules/room-management', label: 'Room management', icon: PackageOpen },
      { to: '/vendor/modules/amenities', label: 'Facilities & amenities', icon: Building2 },
      { to: '/vendor/modules/gallery', label: 'Photos & gallery', icon: Building2 },
      { to: '/vendor/modules/policies', label: 'Policies', icon: ShieldCheck },
      { to: '/vendor/modules/documents', label: 'Property documents', icon: ShieldCheck },
    ],
  },
  {
    label: 'Reservations',
    items: [
      { to: '/vendor/bookings', label: 'All reservations', icon: CalendarDays },
      { to: '/vendor/modules/upcoming-bookings', label: 'Upcoming bookings', icon: CalendarDays },
      { to: '/vendor/modules/current-guests', label: 'Current guests', icon: UsersRound },
      { to: '/vendor/modules/completed-stays', label: 'Completed stays', icon: CalendarDays },
      { to: '/vendor/modules/cancelled-bookings', label: 'Cancelled bookings', icon: CalendarDays },
      { to: '/vendor/modules/booking-requests', label: 'Booking requests', icon: CalendarDays },
      { to: '/vendor/modules/guest-management', label: 'Guest management', icon: UsersRound },
    ],
  },
  {
    label: 'Inventory & pricing',
    items: [
      { to: '/vendor/inventory', label: 'Inventory calendar', icon: CalendarDays },
      { to: '/vendor/modules/availability-management', label: 'Availability management', icon: PackageOpen },
      { to: '/vendor/modules/rates-pricing', label: 'Rates & pricing', icon: Wallet },
      { to: '/vendor/modules/rate-plans', label: 'Rate plans', icon: Wallet },
      { to: '/vendor/modules/minimum-stay', label: 'Minimum stay', icon: CalendarDays },
      { to: '/vendor/modules/maximum-stay', label: 'Maximum stay', icon: CalendarDays },
      { to: '/vendor/modules/stop-sell', label: 'Stop sell', icon: PackageOpen },
      { to: '/vendor/modules/closed-dates', label: 'Closed dates', icon: CalendarDays },
      { to: '/vendor/modules/bulk-update', label: 'Bulk update', icon: PackageOpen },
    ],
  },
  {
    label: 'Distribution & channels',
    items: [
      { to: '/vendor/modules/channel-manager', label: 'Channel manager', icon: KeyRound },
      { to: '/vendor/modules/ota-connections', label: 'OTA connections', icon: KeyRound },
      { to: '/vendor/modules/channel-mapping', label: 'Channel mapping', icon: KeyRound },
      { to: '/vendor/modules/sync-status', label: 'Synchronization status', icon: KeyRound },
      { to: '/vendor/modules/connection-logs', label: 'Connection logs', icon: KeyRound },
    ],
  },
  {
    label: 'Growth & marketing',
    items: [
      { to: '/vendor/modules/promotions', label: 'Promotions', icon: TrendingUp },
      { to: '/vendor/modules/discount-offers', label: 'Discount offers', icon: Percent },
      { to: '/vendor/modules/coupons', label: 'Coupons', icon: Percent },
      { to: '/vendor/modules/deals', label: 'Deals', icon: Percent },
      { to: '/vendor/reviews', label: 'Reviews & ratings', icon: Star },
    ],
  },
  {
    label: 'Finance',
    items: [
      { to: '/vendor/earnings', label: 'Earnings', icon: Wallet },
      { to: '/vendor/earnings', label: 'Payments', icon: Wallet },
      { to: '/vendor/earnings', label: 'Settlements', icon: Wallet },
      { to: '/vendor/earnings', label: 'Commission details', icon: Wallet },
      { to: '/vendor/earnings', label: 'Invoices', icon: Wallet },
      { to: '/vendor/earnings', label: 'Financial reports', icon: BarChart3 },
    ],
  },
  {
    label: 'Analytics',
    items: [
      { to: '/vendor/analytics', label: 'Booking analytics', icon: BarChart3 },
      { to: '/vendor/analytics', label: 'Revenue analytics', icon: TrendingUp },
      { to: '/vendor/analytics', label: 'Occupancy reports', icon: Percent },
      { to: '/vendor/analytics', label: 'Cancellation reports', icon: Percent },
      { to: '/vendor/analytics', label: 'Property performance', icon: Building2 },
    ],
  },
  {
    label: 'Account & support',
    items: [
      { to: '/vendor/modules/staff-management', label: 'Staff management', icon: UsersRound },
      { to: '/vendor/modules/roles-permissions', label: 'Roles & permissions', icon: ShieldCheck },
      { to: '/vendor/profile', label: 'Business profile', icon: Building2 },
      { to: '/vendor/profile', label: 'Account settings', icon: UserRound },
      { to: '/vendor/notifications', label: 'Notifications', icon: Bell },
      { to: '/vendor/support', label: 'Help centre', icon: CircleHelp },
      { to: '/vendor/support', label: 'Support tickets', icon: MessageSquareText },
      { to: '/vendor/profile', label: 'Profile', icon: UserRound },
    ],
  },
];

const navigation = navigationGroups.flatMap((group) => group.items);

export default function VendorLayout() {
  const auth = useAuth('vendor');
  const { subscribe } = useSocket('vendor');
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState(['Overview']);
  const [unread, setUnread] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;
    const loadUnread = () => {
      engagementService.unreadCount('vendor')
        .then((result) => {
          const count = typeof result === 'number' ? result : result?.unread ?? result?.count ?? result?.unreadCount;
          if (active && Number.isFinite(Number(count))) setUnread(Number(count));
        })
        .catch(() => { if (active) setUnread(null); });
    };
    loadUnread();
    const unsub = subscribe((ev) => {
      if (ev === 'notification' || ev === 'booking:new') loadUnread();
    });
    return () => { active = false; unsub(); };
  }, [location.pathname, subscribe]);

  useEffect(() => setMenuOpen(false), [location.pathname]);
  useEffect(() => {
    const active = navigationGroups.find((group) =>
      group.items.some((item) => location.pathname === item.to || location.pathname.startsWith(`${item.to}/`)),
    );
    if (active) setOpenGroups((current) => current.includes(active.label) ? current : [...current, active.label]);
  }, [location.pathname]);

  const logout = async () => {
    setLoggingOut(true);
    try {
      await auth.logout();
      navigate('/vendor/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  const vendor = auth.vendor || {};
  const user = auth.user || {};
  const displayName = vendor.businessName || vendor.name || user.name || 'Your business';

  return (
    <div className={`vendor-app${collapsed ? ' is-collapsed' : ''}${menuOpen ? ' menu-open' : ''}`}>
      {menuOpen && <button className="vendor-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <aside className="vendor-sidebar">
        <Link to="/vendor" className="vendor-brand" aria-label="HotelUpWala Partner home">
          <BrandMark className="vendor-brand-mark" alt="" />
          <span className="vendor-brand-copy"><b>hotelupwala</b><small>PARTNER PORTAL</small></span>
        </Link>
        <div className="vendor-workspace">
          <span className="vendor-workspace-avatar">{displayName.slice(0, 1).toUpperCase()}</span>
          <span className="vendor-workspace-text"><b>{displayName}</b><small>Hospitality partner</small></span>
          <ChevronDown size={15} />
        </div>
        <nav className="vendor-nav" aria-label="Vendor navigation">
          {navigationGroups.map((group) => (
            <details
              key={group.label}
              className="vendor-nav-group"
              open={openGroups.includes(group.label)}
            >
              <summary
                onClick={(event) => {
                  event.preventDefault();
                  setOpenGroups((current) => current.includes(group.label)
                    ? current.filter((label) => label !== group.label)
                    : [...current, group.label]);
                }}
              >
                <span>{group.label}</span><ChevronDown size={14} />
              </summary>
              <div>
                {group.items.map(({ to, label, icon: Icon }) => (
                  <NavLink key={`${to}-${label}`} to={to} className={({ isActive }) => `vendor-nav-link${isActive ? ' active' : ''}`}>
                    <Icon size={17} strokeWidth={1.8} />
                    <span>{label}</span>
                    {label === 'Notifications' && unread > 0 && <em>{unread > 9 ? '9+' : unread}</em>}
                  </NavLink>
                ))}
              </div>
            </details>
          ))}
        </nav>
        <div className="vendor-sidebar-bottom">
          <div className="vendor-help-card">
            <span className="vendor-help-icon"><MessageSquareText size={17} /></span>
            <b>Need a hand?</b>
            <p>Our partner team is here to help.</p>
            <Link to="/vendor/support">Visit support <span>↗</span></Link>
          </div>
          <button className="vendor-logout" type="button" onClick={logout} disabled={loggingOut}>
            <LogOut size={17} /> {loggingOut ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      </aside>
      <div className="vendor-main">
        <header className="vendor-topbar">
          <button className="vendor-icon-button vendor-mobile-menu" onClick={() => setMenuOpen((v) => !v)} aria-label={menuOpen ? 'Close menu' : 'Open menu'}>
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
          <button className="vendor-icon-button vendor-collapse" onClick={() => setCollapsed((v) => !v)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
          </button>
          <div className="vendor-topbar-context"><span>Partner workspace</span><b> / {navigation.find((item) => item.to === location.pathname)?.label || 'Manage your business'}</b></div>
          <div className="vendor-topbar-actions">
            <Link to="/vendor/notifications" className="vendor-icon-button vendor-notify" aria-label="Notifications">
              <Bell size={19} />{unread > 0 && <i />}
            </Link>
            <div className="vendor-topbar-divider" />
            <Link to="/vendor/profile" className="vendor-account">
              <span>{(user.name || displayName).slice(0, 1).toUpperCase()}</span>
              <div><b>{user.name || vendor.ownerName || 'Partner account'}</b><small>Vendor account</small></div>
            </Link>
          </div>
        </header>
        <main className="vendor-content"><Outlet /></main>
      </div>
    </div>
  );
}

export function VendorOnlyLayout() {
  const auth = useAuth('vendor');
  useEffect(() => {
    if (!auth.initialized && !auth.loading) auth.ensureSession();
  }, [auth]);
  return <Outlet />;
}

export function vendorErrorMessage(error) {
  return extractError(error, 'We could not load this page. Please try again.');
}
