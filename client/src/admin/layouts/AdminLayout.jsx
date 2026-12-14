import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, Banknote, Building2, ChevronLeft, ChevronRight, CircleHelp,
  CalendarRange, ClipboardList, CreditCard, FileBarChart, FileText, Hotel, KeyRound, LayoutDashboard, PanelsTopLeft,
  LogOut, Menu, MessageSquare, Network, Settings, ShieldCheck, TicketPercent, Users, Wallet, X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext.jsx';
import { authApi } from '../../services/authService.js';
import { extractError } from '../../utils/format.js';
import AdminNotificationBell from '../components/AdminNotificationBell.jsx';
import BrandMark from '../../components/ui/BrandMark.jsx';
import '../../styles/admin/admin.css';

const groups = [
  {
    title: 'Workspace',
    links: [
      ['/', 'Overview', LayoutDashboard, 'dashboard.view'],
      ['/vendors', 'Vendors & KYC', Building2, 'vendors.view'],
      ['/hotels', 'Hotel moderation', Hotel, 'hotels.view'],
      ['/customers', 'Customers', Users, 'customers.view'],
    ],
  },
  {
    title: 'Operations',
    links: [
      ['/bookings', 'Bookings', ClipboardList, 'bookings.view'],
      ['/inventory', 'Inventory monitor', CalendarRange, 'hotels.view'],
      ['/payments', 'Payments & refunds', CreditCard, 'payments.view'],
      ['/payouts', 'Payouts', Wallet, 'payouts.manage'],
      ['/ledger', 'Vendor ledger', Banknote, 'payouts.manage'],
      ['/reviews', 'Reviews', MessageSquare, 'content.manage'],
      ['/inbox', 'Inbox & broadcasts', CircleHelp, 'support.manage'],
    ],
  },
  {
    title: 'Platform',
    links: [
      ['/homepage', 'Homepage management', PanelsTopLeft, 'content.manage'],
      ['/catalogue', 'Master data & CMS', FileText, 'content.manage'],
      ['/coupons', 'Coupons', TicketPercent, 'coupons.manage'],
      ['/ota', 'OTA & channels', Network, 'settings.manage'],
      ['/settings', 'Settings', Settings, 'settings.manage'],
      ['/audit', 'Audit log', Activity, 'audit.view'],
      ['/admins', 'Administrators', ShieldCheck, 'admins.manage'],
      ['/reports', 'Reports', FileBarChart, 'reports.view'],
    ],
  },
];

export default function AdminLayout({ children }) {
  const auth = useAuth('admin');
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwBusy, setPwBusy] = useState(false);

  useEffect(() => setMobileOpen(false), [location.pathname]);

  const can = (perm) => {
    if (!perm || auth.user?.isSuperAdmin) return true;
    return Array.isArray(auth.user?.permissions) && auth.user.permissions.includes(perm);
  };

  async function signOut() {
    await auth.logout();
    navigate('/admin/login', { replace: true });
  }

  async function submitPassword(e) {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      toast.error('New passwords do not match.');
      return;
    }
    setPwBusy(true);
    try {
      await authApi.changePassword('admin', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      toast.success('Admin password changed.');
      setPwOpen(false);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(extractError(err, 'Could not change password.'));
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <div className={`admin-shell ${collapsed ? 'is-collapsed' : ''}`}>
      {mobileOpen && (
        <button className="admin-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />
      )}
      <aside className={`admin-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="admin-brand">
          <BrandMark className="admin-brand-mark" alt="" />
          <span className="admin-brand-copy">
            <strong>HotelUpWala</strong>
            <small>CONTROL CENTER</small>
          </span>
          <button
            className="admin-icon-button admin-mobile-close"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <div className="admin-workspace">
          <span className="admin-workspace-dot" />{' '}
          {auth.user?.isSuperAdmin ? 'Super admin workspace' : 'Admin workspace'}
        </div>
        <nav className="admin-navigation" aria-label="Admin navigation">
          {groups.map((group) => {
            const visible = group.links.filter(([, , , perm]) => can(perm));
            if (!visible.length) return null;
            return (
              <section key={group.title} className="admin-nav-group">
                <p>{group.title}</p>
                {visible.map(([path, label, Icon]) => (
                  <NavLink
                    key={path}
                    to={`/admin${path === '/' ? '' : path}`}
                    end={path === '/'}
                    title={label}
                    aria-label={label}
                    className={({ isActive }) => `admin-nav-link${isActive ? ' active' : ''}`}
                  >
                    <Icon size={18} strokeWidth={1.8} />
                    <span>{label}</span>
                  </NavLink>
                ))}
              </section>
            );
          })}
        </nav>
        <div className="admin-sidebar-footer">
          <div className="admin-profile-avatar">{(auth.user?.name || 'A').slice(0, 1).toUpperCase()}</div>
          <div className="admin-profile-copy">
            <strong>{auth.user?.name || 'Administrator'}</strong>
            <small>{auth.user?.email || 'Admin account'}</small>
          </div>
          <button
            className="admin-icon-button"
            title="Change password"
            aria-label="Change password"
            onClick={() => setPwOpen(true)}
          >
            <KeyRound size={16} />
          </button>
          <button className="admin-icon-button" title="Sign out" aria-label="Sign out" onClick={signOut}>
            <LogOut size={17} />
          </button>
        </div>
        <button
          className="admin-collapse"
          onClick={() => setCollapsed((v) => !v)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
        </button>
      </aside>
      <div className="admin-main">
        <header className="admin-topbar">
          <button
            className="admin-icon-button admin-menu-toggle"
            aria-label="Open navigation"
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={20} />
          </button>
          <div className="admin-breadcrumb">
            <span>HotelUpWala</span>
            <span>/</span>
            <strong>Administration</strong>
          </div>
          <div className="admin-topbar-right">
            <span className="admin-live-dot" /> Live operations <AdminNotificationBell />
            <span className="admin-topbar-avatar">{(auth.user?.name || 'A').slice(0, 1).toUpperCase()}</span>
          </div>
        </header>
        <main className="admin-content">{children || <Outlet />}</main>
        <footer className="admin-footer">
          <span>HotelUpWala · Admin console</span>
          <span>Secure operations workspace</span>
        </footer>
      </div>

      {pwOpen && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPwOpen(false);
          }}
        >
          <section className="admin-modal" role="dialog" aria-modal="true" aria-label="Change password">
            <div className="admin-modal-header">
              <div>
                <span className="admin-eyebrow">SECURITY</span>
                <h2>Change password</h2>
              </div>
              <button className="admin-icon-button" onClick={() => setPwOpen(false)} aria-label="Close">
                <X size={19} />
              </button>
            </div>
            <form className="admin-form admin-dialog-form" onSubmit={submitPassword}>
              <label>
                Current password
                <input
                  type="password"
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                />
              </label>
              <label>
                New password (min 8 chars, letter + number)
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                />
              </label>
              <label>
                Confirm new password
                <input
                  type="password"
                  required
                  minLength={8}
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                />
              </label>
              <div className="admin-modal-actions">
                <button type="button" className="admin-button secondary" onClick={() => setPwOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="admin-button primary" disabled={pwBusy}>
                  {pwBusy ? 'Updating…' : 'Update password'}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}