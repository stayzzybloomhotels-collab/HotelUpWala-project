import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, KeyRound, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../../context/AuthContext.jsx';
import { authApi } from '../../../services/authService.js';
import { extractError } from '../../../utils/format.js';
import AdminNotificationBell from '../components/AdminNotificationBell.jsx';
import BrandMark from '../../../components/ui/BrandMark.jsx';
import { adminNavigation, isNavItemActive, resolveNavContext } from '../utils/adminNavigation.js';
import '../../../styles/admin/admin.css';

const STORAGE_KEY = 'huw-admin-sidebar-collapsed';
const readCollapsed = () => {
  try { return window.localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
};

export default function AdminLayout({ children }) {
  const auth = useAuth('admin');
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [closedGroups, setClosedGroups] = useState({});
  const [menuOpen, setMenuOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwBusy, setPwBusy] = useState(false);
  const profileRef = useRef(null);

  const can = useCallback((perm) => {
    if (!perm || auth.user?.isSuperAdmin) return true;
    return Array.isArray(auth.user?.permissions) && auth.user.permissions.includes(perm);
  }, [auth.user]);

  const groups = useMemo(
    () => adminNavigation.map((group) => ({ ...group, items: group.items.filter((item) => can(item.perm)) })).filter((group) => group.items.length),
    [can],
  );

  const context = resolveNavContext(location);
  const activeGroupId = groups.find((group) => group.items.some((item) => isNavItemActive(item, location)))?.id
    || groups.find((group) => group.title === context.group)?.id;

  useEffect(() => { setMobileOpen(false); setMenuOpen(false); }, [location.pathname, location.search]);
  useEffect(() => { document.title = `${context.label} · HotelUpWala Admin`; }, [context.label]);
  useEffect(() => { if (activeGroupId) setClosedGroups((current) => (current[activeGroupId] ? { ...current, [activeGroupId]: false } : current)); }, [activeGroupId]);
  useEffect(() => {
    try { window.localStorage.setItem(STORAGE_KEY, collapsed ? '1' : '0'); } catch { /* storage unavailable */ }
  }, [collapsed]);
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = (event) => { if (!profileRef.current?.contains(event.target)) setMenuOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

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

  const initial = (auth.user?.name || 'A').slice(0, 1).toUpperCase();
  const mode = import.meta.env?.MODE;
  const showEnv = mode && mode !== 'production';
  const railMode = collapsed && !mobileOpen;

  return (
    <div className={`admin-shell ${collapsed ? 'is-collapsed' : ''}`}>
      {mobileOpen && <button className="admin-scrim" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}

      <aside className={`admin-sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Admin sidebar">
        <div className="admin-brand">
          <BrandMark className="admin-brand-mark" alt="" />
          <span className="admin-brand-copy"><strong>HotelUpWala</strong><small>Admin</small></span>
          <button className="admin-icon-button admin-mobile-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}><X size={18} /></button>
        </div>

        <nav className="admin-navigation" aria-label="Admin navigation">
          {groups.map((group) => {
            const isClosed = !railMode && closedGroups[group.id] && group.id !== activeGroupId;
            const single = group.items.length === 1;
            return (
              <section key={group.id} className="admin-nav-group">
                {!single && (
                  <button type="button" className="admin-nav-group-toggle" aria-expanded={!isClosed} onClick={() => setClosedGroups((current) => ({ ...current, [group.id]: !current[group.id] }))}>
                    <span>{group.title}</span>
                    {isClosed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  </button>
                )}
                {(!isClosed || railMode) && (
                  <div className="admin-nav-items">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item, location);
                      return (
                        <Link
                          key={`${item.to}${item.search || ''}`}
                          to={item.search ? `${item.to}?${item.search}` : item.to}
                          className={`admin-nav-link${active ? ' active' : ''}`}
                          aria-current={active ? 'page' : undefined}
                          title={railMode ? item.label : undefined}
                        >
                          <Icon size={17} strokeWidth={1.8} />
                          <span>{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </nav>

        <button className="admin-collapse" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : undefined}>
          {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} /><span>Collapse</span></>}
        </button>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <button className="admin-icon-button admin-menu-toggle" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20} /></button>
          <button className="admin-icon-button admin-rail-toggle" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed((value) => !value)}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <nav className="admin-breadcrumb" aria-label="Breadcrumb">
            <Link to="/admin">HotelUpWala</Link>
            {context.group !== 'Overview' && <><ChevronRight size={13} /><span>{context.group}</span></>}
            <ChevronRight size={13} />
            <strong aria-current="page">{context.label}</strong>
          </nav>
          <div className="admin-topbar-right">
            {showEnv && <span className="admin-env-badge" title="Vite build mode">{mode}</span>}
            <AdminNotificationBell />
            <div className="admin-profile" ref={profileRef}>
              <button type="button" className="admin-profile-trigger" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>
                <span className="admin-topbar-avatar">{initial}</span>
                <span className="admin-profile-copy"><strong>{auth.user?.name || 'Administrator'}</strong><small>{auth.user?.isSuperAdmin ? 'Super admin' : 'Admin'}</small></span>
                <ChevronDown size={14} />
              </button>
              {menuOpen && (
                <div className="admin-profile-menu" role="menu">
                  <div className="admin-profile-menu-head"><strong>{auth.user?.name || 'Administrator'}</strong><small>{auth.user?.email || 'Admin account'}</small></div>
                  <button type="button" role="menuitem" className="admin-menu-item" onClick={() => { setMenuOpen(false); setPwOpen(true); }}><KeyRound size={15} /> Change password</button>
                  <div className="admin-menu-divider" role="separator" />
                  <button type="button" role="menuitem" className="admin-menu-item danger" onClick={signOut}><LogOut size={15} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="admin-content" id="admin-main">{children || <Outlet />}</main>
      </div>

      {pwOpen && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setPwOpen(false); }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-label="Change password">
            <div className="admin-modal-header">
              <div><h2>Change password</h2></div>
              <button className="admin-icon-button" onClick={() => setPwOpen(false)} aria-label="Close"><X size={18} /></button>
            </div>
            <form className="admin-form admin-dialog-form" onSubmit={submitPassword}>
              <label>
                Current password
                <input type="password" required value={pwForm.currentPassword} onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })} />
              </label>
              <label>
                New password (min 8 chars, letter + number)
                <input type="password" required minLength={8} value={pwForm.newPassword} onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })} />
              </label>
              <label>
                Confirm new password
                <input type="password" required minLength={8} value={pwForm.confirmPassword} onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })} />
              </label>
              <div className="admin-modal-actions">
                <button type="button" className="admin-button secondary" onClick={() => setPwOpen(false)}>Cancel</button>
                <button type="submit" className="admin-button primary" disabled={pwBusy}>{pwBusy ? 'Updating…' : 'Update password'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
