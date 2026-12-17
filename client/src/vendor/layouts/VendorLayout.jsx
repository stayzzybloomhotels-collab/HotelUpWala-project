import { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Bell,
  BarChart3,
  BadgeDollarSign,
  Building2,
  CalendarDays,
  CalendarRange,
  ChevronDown,
  CircleHelp,
  CircleDollarSign,
  CircleX,
  ClipboardList,
  DoorOpen,
  FileText,
  Gauge,
  Image,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  LogIn,
  LogOut,
  Menu,
  MessageSquareText,
  PanelLeftClose,
  PanelLeftOpen,
  Percent,
  Plus,
  ReceiptText,
  Search,
  Settings,
  ShieldCheck,
  Star,
  Ticket,
  TrendingUp,
  UsersRound,
  UserRound,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { engagementService } from '../../services/engagementService.js';
import { vendorService } from '../../services/vendorService.js';
import { extractError } from '../../utils/format.js';
import BrandMark from '../../components/ui/BrandMark.jsx';
import '../../styles/vendor/layout.css';

const navigationGroups = [
  {
    label: 'Overview',
    items: [
      {
        to: '/vendor/dashboard',
        label: 'Dashboard',
        icon: LayoutDashboard,
      },
      {
        to: '/vendor/analytics',
        label: 'Business Analytics',
        icon: BarChart3,
      },
    ],
  },
  {
    label: 'Property Management',
    items: [
      {
        to: '/vendor/properties',
        label: 'My Properties',
        icon: Building2,
      },
      {
        to: '/vendor/properties/new',
        label: 'Add New Property',
        icon: Plus,
      },
      {
        to: '/vendor/modules/room-types',
        label: 'Room Types & Rooms',
        icon: DoorOpen,
      },
      {
        to: '/vendor/modules/gallery',
        label: 'Photos & Gallery',
        icon: Image,
      },
      {
        to: '/vendor/modules/amenities',
        label: 'Facilities & Amenities',
        icon: ListChecks,
      },
      {
        to: '/vendor/modules/policies',
        label: 'Policies & Documents',
        icon: FileText,
      },
    ],
  },
  {
    label: 'Bookings & Reservations',
    items: [
      {
        to: '/vendor/bookings',
        label: 'All Bookings',
        icon: CalendarDays,
      },
      {
        to: '/vendor/upcoming-bookings',
        label: 'Upcoming Bookings',
        icon: CalendarDays,
      },
      {
        to: '/vendor/check-in',
        label: 'Check-in',
        icon: LogIn,
      },
      {
        to: '/vendor/check-out',
        label: 'Check-out',
        icon: LogOut,
      },
      {
        to: '/vendor/guest-management',
        label: 'Guest Management',
        icon: UsersRound,
      },
      {
        to: '/vendor/cancelled-bookings',
        label: 'Cancelled Bookings',
        icon: CircleX,
      },
    ],
  },
  {
    label: 'Inventory & Pricing',
    items: [
      {
        to: '/vendor/inventory',
        label: 'Inventory Calendar',
        icon: CalendarRange,
      },
      {
        to: '/vendor/inventory?mode=availability',
        label: 'Room Availability',
        icon: DoorOpen,
      },
      {
        to: '/vendor/inventory?mode=rates',
        label: 'Rates & Pricing',
        icon: CircleDollarSign,
      },
      {
        to: '/vendor/inventory?mode=rate-plans',
        label: 'Rate Plans',
        icon: ListChecks,
      },
      {
        to: '/vendor/inventory?mode=bulk',
        label: 'Bulk Updates',
        icon: TrendingUp,
      },
      {
        to: '/vendor/inventory?mode=stop-sell',
        label: 'Stop Sell & Closed Dates',
        icon: CalendarDays,
      },
    ],
  },
  {
    label: 'Revenue & Payments',
    items: [
      {
        to: '/vendor/earnings',
        label: 'Earnings Overview',
        icon: Wallet,
      },
      {
        to: '/vendor/booking-transactions',
        label: 'Booking Transactions',
        icon: ReceiptText,
      },
      {
        to: '/vendor/settlements',
        label: 'Settlements',
        icon: BadgeDollarSign,
      },
      {
        to: '/vendor/invoices-statements',
        label: 'Invoices & Statements',
        icon: FileText,
      },
      {
        to: '/vendor/commission-details',
        label: 'Commission Details',
        icon: Percent,
      },
    ],
  },
  {
    label: 'Marketing & Guest Experience',
    items: [
      {
        to: '/vendor/promotions',
        label: 'Offers & Promotions',
        icon: TrendingUp,
      },
      {
        to: '/vendor/promotions?view=coupons-deals',
        label: 'Coupons & Deals',
        icon: Ticket,
      },
      {
        to: '/vendor/reviews',
        label: 'Reviews & Ratings',
        icon: Star,
      },
      {
        to: '/vendor/reviews?view=feedback',
        label: 'Guest Feedback',
        icon: MessageSquareText,
      },
    ],
  },
  {
    label: 'Reports & Performance',
    items: [
      {
        to: '/vendor/analytics?report=revenue',
        label: 'Revenue Reports',
        icon: CircleDollarSign,
      },
      {
        to: '/vendor/analytics?report=occupancy',
        label: 'Occupancy Reports',
        icon: Gauge,
      },
      {
        to: '/vendor/analytics?report=bookings',
        label: 'Booking Reports',
        icon: ClipboardList,
      },
      {
        to: '/vendor/analytics?report=property',
        label: 'Property Performance',
        icon: Building2,
      },
    ],
  },
  {
    label: 'Account & Team',
    items: [
      {
        to: '/vendor/profile',
        label: 'Business Profile',
        icon: UserRound,
      },
      {
        to: '/vendor/staff-management',
        label: 'Staff Management',
        icon: UsersRound,
      },
      {
        to: '/vendor/roles-permissions',
        label: 'Roles & Permissions',
        icon: ShieldCheck,
      },
      {
        to: '/vendor/notifications',
        label: 'Notifications',
        icon: Bell,
      },
      {
        to: '/vendor/account-settings',
        label: 'Account Settings',
        icon: Settings,
      },
    ],
  },
  {
    label: 'Support',
    items: [
      {
        to: '/vendor/support',
        label: 'Help & Support',
        icon: CircleHelp,
      },
      {
        to: '/vendor/support?view=tickets',
        label: 'Support Tickets',
        icon: MessageSquareText,
      },
      {
        to: '/vendor/help-centre',
        label: 'Help Centre',
        icon: LifeBuoy,
      },
    ],
  },
];

const routeContexts = [
  { pattern: /^\/vendor\/dashboard\/?$/, title: 'Dashboard', breadcrumb: ['Partner workspace', 'Overview'] },
  { pattern: /^\/vendor\/analytics\/?$/, title: 'Analytics', breadcrumb: ['Partner workspace', 'Overview'] },
  { pattern: /^\/vendor\/properties\/new\/?$/, title: 'Add property', breadcrumb: ['Partner workspace', 'Property', 'Properties'] },
  { pattern: /^\/vendor\/properties\/[^/]+\/edit\/?$/, title: 'Edit property', breadcrumb: ['Partner workspace', 'Property', 'Properties'] },
  { pattern: /^\/vendor\/properties\/[^/]+\/rooms\/?$/, title: 'Rooms & inventory', breadcrumb: ['Partner workspace', 'Property', 'Properties'] },
  { pattern: /^\/vendor\/properties\/[^/]+\/?$/, title: 'Property details', breadcrumb: ['Partner workspace', 'Property', 'Properties'] },
  { pattern: /^\/vendor\/properties\/?$/, title: 'Properties', breadcrumb: ['Partner workspace', 'Property'] },
  { pattern: /^\/vendor\/hotels\/?$/, title: 'Properties', breadcrumb: ['Partner workspace', 'Property'] },
  { pattern: /^\/vendor\/inventory\/?$/, title: 'Rooms & inventory', breadcrumb: ['Partner workspace', 'Property'] },
  { pattern: /^\/vendor\/rooms\/?$/, title: 'Rooms & inventory', breadcrumb: ['Partner workspace', 'Property'] },
  { pattern: /^\/vendor\/bookings\/[^/]+\/?$/, title: 'Booking details', breadcrumb: ['Partner workspace', 'Reservations', 'Bookings'] },
  { pattern: /^\/vendor\/bookings\/?$/, title: 'Bookings', breadcrumb: ['Partner workspace', 'Reservations'] },
  { pattern: /^\/vendor\/earnings\/?$/, title: 'Earnings & payments', breadcrumb: ['Partner workspace', 'Business'] },
  { pattern: /^\/vendor\/modules\/promotions\/?$/, title: 'Offers & promotions', breadcrumb: ['Partner workspace', 'Business'] },
  { pattern: /^\/vendor\/modules\/[^/]+\/?$/, title: 'Workspace module', breadcrumb: ['Partner workspace', 'Business'] },
  { pattern: /^\/vendor\/profile\/?$/, title: 'Business profile', breadcrumb: ['Partner workspace', 'Account'] },
  { pattern: /^\/vendor\/onboarding\/?$/, title: 'Business onboarding', breadcrumb: ['Partner workspace', 'Account'] },
  { pattern: /^\/vendor\/reviews\/?$/, title: 'Reviews & ratings', breadcrumb: ['Partner workspace', 'Business'] },
  { pattern: /^\/vendor\/notifications\/?$/, title: 'Notifications', breadcrumb: ['Partner workspace', 'Account'] },
  { pattern: /^\/vendor\/support\/[^/]+\/?$/, title: 'Support ticket', breadcrumb: ['Partner workspace', 'Account', 'Help & support'] },
  { pattern: /^\/vendor\/support\/?$/, title: 'Help & support', breadcrumb: ['Partner workspace', 'Account'] },
];

const NAV_BASE = 'https://hotelupwala.local';
const navItems = navigationGroups.flatMap((group) => group.items.map((item) => ({ ...item, group: group.label })));

// The sidebar item that exactly matches the page. Several items share one path and differ only by
// query (?mode=, ?view=, ?report=), so the item that matches the most query values wins.
function matchNavItem(pathname, search) {
  const current = new URLSearchParams(search);
  let best = null;
  let bestScore = -1;
  for (const item of navItems) {
    const target = new URL(item.to, NAV_BASE);
    if (target.pathname !== pathname) continue;
    const required = [...target.searchParams.entries()];
    if (!required.every(([key, value]) => current.get(key) === value)) continue;
    if (required.length > bestScore) {
      best = item;
      bestScore = required.length;
    }
  }
  return best;
}

// Exact match, otherwise the item that owns a nested page (e.g. /vendor/properties/:id/rooms -> My Properties).
function matchNavSection(pathname, search) {
  const exact = matchNavItem(pathname, search);
  if (exact) return exact;
  let owner = null;
  let ownerLength = -1;
  for (const item of navItems) {
    const itemPath = new URL(item.to, NAV_BASE).pathname;
    if (pathname.startsWith(`${itemPath}/`) && itemPath.length > ownerLength) {
      owner = item;
      ownerLength = itemPath.length;
    }
  }
  return owner;
}

function getRouteContext(pathname, search) {
  const item = matchNavItem(pathname, search);
  if (item) return {
    title: item.label,
    breadcrumb: ['Partner workspace', item.group],
  };
  const match = routeContexts.find(({ pattern }) => pattern.test(pathname));
  if (match) return match;
  return { title: 'Vendor workspace', breadcrumb: ['Partner workspace'] };
}

export default function VendorLayout() {
  const auth = useAuth('vendor');
  const { subscribe } = useSocket('vendor');
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [menuOpen, setMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState(['Overview']);
  const [unread, setUnread] = useState(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [properties, setProperties] = useState([]);
  const [propertiesLoading, setPropertiesLoading] = useState(true);
  const profileRef = useRef(null);
  const propertyId = searchParams.get('propertyId') || '';

  useEffect(() => {
    let active = true;
    vendorService.listHotels({ page: 1, limit: 50 })
      .then((result) => {
        if (active) setProperties(Array.isArray(result?.data) ? result.data : result?.items || []);
      })
      .catch(() => {
        if (active) setProperties([]);
      })
      .finally(() => {
        if (active) setPropertiesLoading(false);
      });
    return () => { active = false; };
  }, []);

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

  useEffect(() => setMenuOpen(false), [location.pathname, location.search]);
  useEffect(() => setProfileOpen(false), [location.pathname]);
  useEffect(() => {
    if (!profileOpen) return undefined;
    const handlePointerDown = (event) => {
      if (!profileRef.current?.contains(event.target)) setProfileOpen(false);
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen]);
  useEffect(() => {
    const section = matchNavSection(location.pathname, location.search);
    if (section) setOpenGroups((current) => current.includes(section.group) ? current : [...current, section.group]);
  }, [location.pathname, location.search]);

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
  const accountName = user.name || vendor.ownerName || displayName;
  const accountEmail = user.email || vendor.email || '';
  const routeContext = getRouteContext(location.pathname, location.search);
  const activeNavigation = matchNavItem(location.pathname, location.search);
  const activeSection = matchNavSection(location.pathname, location.search);
  const routeTitle = routeContext.title;
  const routeBreadcrumb = routeContext.breadcrumb;

  const setPropertyFilter = (value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set('propertyId', value);
    else next.delete('propertyId');
    setSearchParams(next, { replace: true });
  };

  // Keep the current page's menu item in view inside the scrolling sidebar.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      document.querySelector('.vendor-nav-link.active')?.scrollIntoView?.({ block: 'nearest' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [location.pathname, location.search, openGroups]);

  const withProperty = (to) => {
    const target = new URL(to, 'https://hotelupwala.local');
    if (propertyId) target.searchParams.set('propertyId', propertyId);
    else target.searchParams.delete('propertyId');
    return `${target.pathname}${target.search}`;
  };

  const quickNavigate = (to) => {
    if (to) navigate(withProperty(to));
  };

  return (
    <div className={`vendor-app${collapsed ? ' is-collapsed' : ''}${menuOpen ? ' menu-open' : ''}`}>
      {menuOpen && <button className="vendor-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <aside className="vendor-sidebar">
        <div className="vendor-sidebar-head">
          <Link to="/vendor" className="vendor-brand" aria-label="HotelUpWala Partner home">
            <BrandMark className="vendor-brand-mark" alt="" />
            <span className="vendor-brand-copy"><b>hotelupwala</b><small>Partner Dashboard</small></span>
          </Link>
          <button className="vendor-sidebar-close" type="button" onClick={() => setMenuOpen(false)} aria-label="Close menu">
            <X size={19} />
          </button>
        </div>
        <nav className="vendor-nav" aria-label="Vendor navigation">
          {navigationGroups.map((group) => (
            <details
              key={group.label}
              className="vendor-nav-group"
              open={collapsed || openGroups.includes(group.label)}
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
                {group.items.map(({ to, label, icon: Icon }) => {
                  const isActive = activeSection?.to === to;
                  return (
                    <Link
                      key={`${to}-${label}`}
                      to={withProperty(to)}
                      className={`vendor-nav-link${isActive ? ' active' : ''}`}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                      <span>{label}</span>
                      {label === 'Notifications' && unread > 0 && <em>{unread > 9 ? '9+' : unread}</em>}
                    </Link>
                  );
                })}
              </div>
            </details>
          ))}
        </nav>
        <div className="vendor-sidebar-bottom">
          <button className="vendor-logout" type="button" onClick={logout} disabled={loggingOut}>
            <LogOut size={17} />
            <span>{loggingOut ? 'Signing out…' : 'Sign out'}</span>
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
          <div className="vendor-topbar-context">
            <span className="vendor-topbar-breadcrumb">{routeBreadcrumb.join(' / ')}</span>
            <strong>{routeTitle}</strong>
          </div>
          <div className="vendor-topbar-tools">
            <label className="vendor-property-select">
              <Building2 size={15} />
              <span className="vendor-visually-hidden">Property selector</span>
              <select value={propertyId} onChange={(event) => setPropertyFilter(event.target.value)} disabled={propertiesLoading}>
                <option value="">All Properties</option>
                {properties.map((property) => (
                  <option key={property.id || property._id} value={property.id || property._id}>
                    {property.hotelName || property.name || 'Property'}
                  </option>
                ))}
              </select>
            </label>
            <label className="vendor-quick-nav">
              <Search size={15} />
              <span className="vendor-visually-hidden">Quick navigation</span>
              <select value={activeNavigation?.to || location.pathname} onChange={(event) => quickNavigate(event.target.value)}>
                <option value={location.pathname}>Quick navigation</option>
                {navigationGroups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map((item) => <option key={item.to} value={item.to}>{item.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>
          <div className="vendor-topbar-actions">
            <Link to="/vendor/notifications" className="vendor-icon-button vendor-notify" aria-label="Notifications">
              <Bell size={19} />{unread > 0 && <i />}
            </Link>
            <Link to={withProperty('/vendor/support')} className="vendor-icon-button" aria-label="Help and support">
              <CircleHelp size={19} />
            </Link>
            <div className="vendor-topbar-divider" />
            <div className="vendor-profile" ref={profileRef}>
              <button
                className="vendor-account"
                type="button"
                aria-haspopup="menu"
                aria-expanded={profileOpen}
                onClick={() => setProfileOpen((value) => !value)}
              >
                <span>{accountName.slice(0, 1).toUpperCase()}</span>
                <div><b>{accountName}</b><small>{vendor.businessName || 'Vendor account'}</small></div>
                <ChevronDown size={15} />
              </button>
              {profileOpen && (
                <div className="vendor-profile-menu" role="menu">
                  <div className="vendor-profile-summary">
                    <span>{accountName.slice(0, 1).toUpperCase()}</span>
                    <div>
                      <b>{accountName}</b>
                      {accountEmail && <small>{accountEmail}</small>}
                      {vendor.businessName && <em>{vendor.businessName}</em>}
                    </div>
                  </div>
                  <div className="vendor-profile-links">
                    <Link to="/vendor/profile" role="menuitem">Business Profile</Link>
                    <Link to="/vendor/account-settings" role="menuitem">Account Settings</Link>
                    <Link to="/vendor/support" role="menuitem">Help & Support</Link>
                    <button type="button" role="menuitem" onClick={logout} disabled={loggingOut}>
                      {loggingOut ? 'Signing out…' : 'Sign out'}
                    </button>
                  </div>
                </div>
              )}
            </div>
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
