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
    <div className={`font-admin text-[13px] leading-normal text-admin-text tabular-nums antialiased min-h-screen flex bg-admin-surface [&_*]:box-border [&_*::before]:box-border [&_*::after]:box-border [&_button]:font-inherit [&_input]:font-inherit [&_select]:font-inherit [&_textarea]:font-inherit [&_a]:text-inherit [&_a]:no-underline [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-admin-ink [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:rounded [&.is-collapsed_[data-tw-admin-sidebar]]:w-[68px] [&.is-collapsed_[data-tw-admin-sidebar]]:basis-[68px] [&.is-collapsed_[data-tw-admin-brand]]:justify-center [&.is-collapsed_[data-tw-admin-brand]]:p-0 [&.is-collapsed_[data-tw-admin-brand-copy]]:hidden [&.is-collapsed_[data-tw-admin-nav-group-toggle]]:hidden [&.is-collapsed_[data-tw-admin-nav-link]_span]:hidden [&.is-collapsed_[data-tw-admin-collapse]_span]:hidden [&.is-collapsed_[data-tw-admin-navigation]]:px-2.5 [&.is-collapsed_[data-tw-admin-nav-link]]:justify-center [&.is-collapsed_[data-tw-admin-nav-link]]:p-0 [&.is-collapsed_[data-tw-admin-nav-group]]:py-1.5 [&.is-collapsed_[data-tw-admin-nav-group]]:px-0 [&.is-collapsed_[data-tw-admin-collapse]]:justify-center [&.is-collapsed_[data-tw-admin-collapse]]:p-0 [&.is-collapsed_[data-tw-admin-nav-link].active::before]:-left-2.5 max-[900px]:[&.is-collapsed_[data-tw-admin-sidebar]]:w-[280px] max-[900px]:[&.is-collapsed_[data-tw-admin-sidebar]]:basis-[280px] max-[900px]:[&.is-collapsed_[data-tw-admin-brand]]:justify-start max-[900px]:[&.is-collapsed_[data-tw-admin-brand]]:py-0 max-[900px]:[&.is-collapsed_[data-tw-admin-brand]]:px-4 max-[900px]:[&.is-collapsed_[data-tw-admin-brand-copy]]:flex max-[900px]:[&.is-collapsed_[data-tw-admin-nav-group-toggle]]:flex max-[900px]:[&.is-collapsed_[data-tw-admin-nav-link]_span]:inline max-[900px]:[&.is-collapsed_[data-tw-admin-nav-link]]:justify-start max-[900px]:[&.is-collapsed_[data-tw-admin-nav-link]]:py-0 max-[900px]:[&.is-collapsed_[data-tw-admin-nav-link]]:px-2.5 ${collapsed ? 'is-collapsed' : ''}`}>
      {mobileOpen && <button className="hidden max-[900px]:block max-[900px]:fixed max-[900px]:inset-0 max-[900px]:z-[79] max-[900px]:border-0 max-[900px]:bg-[rgb(16_24_40_/_48%)]" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}

      <aside className={`w-[248px] flex-[0_0_248px] h-screen sticky top-0 flex flex-col text-admin-white bg-admin-ink border-r border-admin-ink z-[80] transition-[width,flex-basis] duration-200 ease-in-out [&_[data-tw-admin-icon-button]]:text-admin-disabled [&_[data-tw-admin-icon-button]:hover:not(:disabled)]:text-admin-white [&_[data-tw-admin-icon-button]:hover:not(:disabled)]:bg-admin-white-8 [&_[data-tw-admin-icon-button].active]:text-admin-white [&_[data-tw-admin-icon-button].active]:bg-admin-white-8 max-[900px]:fixed max-[900px]:left-0 max-[900px]:top-0 max-[900px]:w-[280px] max-[900px]:basis-[280px] max-[900px]:-translate-x-full max-[900px]:transition max-[900px]:shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)] max-[900px]:[&.mobile-open]:transform-none motion-reduce:animate-none motion-reduce:transition-none ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Admin sidebar" data-tw-admin-sidebar="" >
        <div className="h-14 flex-[0_0_56px] flex items-center gap-2.5 py-0 px-4 border-b border-admin-white-7" data-tw-admin-brand="" >
          <BrandMark className="w-8 h-8 flex-[0_0_32px] object-contain" alt="" />
          <span className="flex flex-col leading-[1.15] whitespace-nowrap [&_strong]:text-admin-white [&_strong]:text-[15px] [&_strong]:font-bold [&_strong]:tracking-[-.2px] [&_small]:text-admin-sidebar-subtle [&_small]:text-[11px] [&_small]:font-semibold [&_small]:tracking-[.2px]" data-tw-admin-brand-copy="" ><strong>HotelUpWala</strong><small>Admin</small></span>
          <button className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed hidden max-[900px]:inline-grid max-[900px]:ml-auto" aria-label="Close navigation" onClick={() => setMobileOpen(false)} data-tw-admin-icon-button="" ><X size={18} /></button>
        </div>

        <nav className="flex-1 overflow-y-auto pt-2 px-2.5 pb-3" aria-label="Admin navigation" data-tw-admin-navigation="" >
          {groups.map((group) => {
            const isClosed = !railMode && closedGroups[group.id] && group.id !== activeGroupId;
            const single = group.items.length === 1;
            return (
              <section key={group.id} className="py-1 px-0 border-t border-admin-white-7 mt-1 pt-2 first:border-t-0 first:mt-0 first:pt-1" data-tw-admin-nav-group="" >
                {!single && (
                  <button type="button" className="w-full flex items-center justify-between pt-1 px-2 pb-1.5 border-0 bg-transparent text-admin-sidebar-muted text-[11.5px] font-semibold tracking-[.1px] cursor-pointer text-left hover:text-admin-white" aria-expanded={!isClosed} onClick={() => setClosedGroups((current) => ({ ...current, [group.id]: !current[group.id] }))} data-tw-admin-nav-group-toggle="" >
                    <span>{group.title}</span>
                    {isClosed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                  </button>
                )}
                {(!isClosed || railMode) && (
                  <div className="flex flex-col gap-px">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item, location);
                      return (
                        <Link
                          key={`${item.to}${item.search || ''}`}
                          to={item.search ? `${item.to}?${item.search}` : item.to}
                          className={`relative h-[34px] flex items-center gap-2.5 py-0 px-2.5 rounded-md text-admin-sidebar-text text-[13px] font-medium whitespace-nowrap transition-colors duration-150 [&_svg]:shrink-0 [&_svg]:text-admin-disabled hover:bg-admin-white-5 hover:text-admin-white [&:hover_svg]:text-admin-white [&.active]:bg-admin-accent-soft [&.active]:text-admin-accent-light [&.active]:font-semibold [&.active_svg]:text-admin-accent [&.active::before]:content-[''] [&.active::before]:absolute [&.active::before]:-left-2.5 [&.active::before]:top-[7px] [&.active::before]:bottom-[7px] [&.active::before]:w-1 [&.active::before]:rounded-r-[3px] [&.active::before]:bg-admin-accent${active ? ' active' : ''}`}
                          aria-current={active ? 'page' : undefined}
                          title={railMode ? item.label : undefined}
                         data-tw-admin-nav-link="" >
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

        <button className="h-11 flex items-center gap-2 py-0 px-5 border-0 border-t border-admin-white-7 bg-transparent text-admin-disabled text-[12.5px] font-medium cursor-pointer hover:text-admin-white hover:bg-admin-white-5 max-[900px]:hidden" onClick={() => setCollapsed((value) => !value)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={collapsed ? 'Expand sidebar' : undefined} data-tw-admin-collapse="" >
          {collapsed ? <PanelLeftOpen size={17} /> : <><PanelLeftClose size={17} /><span>Collapse</span></>}
        </button>
      </aside>

      <div className="min-w-0 flex-1 flex flex-col">
        <header className="h-14 sticky top-0 z-[60] flex items-center gap-2.5 py-0 px-6 bg-admin-white border-b border-admin-border max-[900px]:py-0 max-[900px]:px-3.5">
          <button className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed hidden max-[900px]:inline-grid" aria-label="Open navigation" onClick={() => setMobileOpen(true)} data-tw-admin-icon-button="" ><Menu size={20} /></button>
          <button className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed text-admin-muted max-[900px]:hidden" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed((value) => !value)} data-tw-admin-icon-button="" >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <nav className="min-w-0 flex items-center gap-1.5 text-admin-muted text-[13px] whitespace-nowrap overflow-hidden [&_a:hover]:text-admin-ink [&_svg]:shrink-0 [&_svg]:text-admin-subtle [&_strong]:text-admin-ink [&_strong]:font-semibold [&_strong]:overflow-hidden [&_strong]:text-ellipsis max-[640px]:[&>a]:hidden max-[640px]:[&>span]:hidden max-[640px]:[&>svg]:hidden" aria-label="Breadcrumb">
            <Link to="/admin">HotelUpWala</Link>
            {context.group !== 'Overview' && <><ChevronRight size={13} /><span>{context.group}</span></>}
            <ChevronRight size={13} />
            <strong aria-current="page">{context.label}</strong>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {showEnv && <span className="py-0.5 px-2 border border-admin-border rounded-full text-admin-warning bg-admin-warning-bg text-[11.5px] font-semibold capitalize" title="Vite build mode">{mode}</span>}
            <AdminNotificationBell />
            <div className="relative" ref={profileRef}>
              <button type="button" className="flex items-center gap-[9px] py-1.5 pr-2 pl-1.5 border border-transparent rounded-full bg-transparent text-admin-muted cursor-pointer hover:bg-admin-surface [&[aria-expanded='true']]:bg-admin-surface max-[900px]:[&>svg]:hidden max-[900px]:p-0.5" aria-haspopup="menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>
                <span className="w-7.5 h-7.5 flex-[0_0_30px] grid place-items-center rounded-full text-admin-white bg-admin-ink text-[12.5px] font-semibold">{initial}</span>
                <span className="flex flex-col items-start leading-[1.2] text-left [&_strong]:max-w-[140px] [&_strong]:overflow-hidden [&_strong]:text-admin-ink [&_strong]:text-[13px] [&_strong]:font-semibold [&_strong]:text-ellipsis [&_strong]:whitespace-nowrap [&_small]:text-admin-muted [&_small]:text-[11.5px] max-[900px]:hidden"><strong>{auth.user?.name || 'Administrator'}</strong><small>{auth.user?.isSuperAdmin ? 'Super admin' : 'Admin'}</small></span>
                <ChevronDown size={14} />
              </button>
              {menuOpen && (
                <div className="absolute top-[calc(100% + 8px)] right-0 w-[240px] p-1.5 border border-admin-border rounded-[10px] bg-admin-white shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)] z-[120]" role="menu">
                  <div className="flex flex-col pt-2 px-2.5 pb-2.5 border-b border-admin-border-muted mb-1.5 [&_strong]:text-admin-ink [&_strong]:text-[13px] [&_small]:overflow-hidden [&_small]:text-admin-muted [&_small]:text-xs [&_small]:text-ellipsis"><strong>{auth.user?.name || 'Administrator'}</strong><small>{auth.user?.email || 'Admin account'}</small></div>
                  <button type="button" role="menuitem" className="w-full flex items-center gap-2 min-h-8 py-0 px-2.5 border-0 rounded-md text-admin-text bg-transparent text-[13px] text-left cursor-pointer enabled:hover:bg-admin-surface enabled:hover:text-admin-ink disabled:text-admin-subtle disabled:cursor-not-allowed [&.danger]:text-admin-danger [&.danger:hover:not(:disabled)]:bg-admin-danger-bg [&.success]:text-admin-success" onClick={() => { setMenuOpen(false); setPwOpen(true); }}><KeyRound size={15} /> Change password</button>
                  <div className="h-px my-[5px] mx-1.5 bg-admin-border-muted" role="separator" />
                  <button type="button" role="menuitem" className="w-full flex items-center gap-2 min-h-8 py-0 px-2.5 border-0 rounded-md text-admin-text bg-transparent text-[13px] text-left cursor-pointer enabled:hover:bg-admin-surface enabled:hover:text-admin-ink disabled:text-admin-subtle disabled:cursor-not-allowed [&.danger]:text-admin-danger [&.danger:hover:not(:disabled)]:bg-admin-danger-bg [&.success]:text-admin-success danger" onClick={signOut}><LogOut size={15} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="w-full max-w-[1480px] flex-1 my-0 mx-auto pt-6 px-7 pb-12 max-[1200px]:px-5 max-[640px]:pt-4.5 max-[640px]:px-3.5 max-[640px]:pb-9" id="admin-main">{children || <Outlet />}</main>
      </div>

      {pwOpen && (
        <div className="fixed inset-0 z-[200] grid place-items-center p-5 bg-[rgb(16_24_40_/_48%)]" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setPwOpen(false); }}>
          <section className="w-[min(520px,_100%)] max-h-[90vh] overflow-y-auto p-5.5 rounded-xl bg-admin-white shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)] max-[640px]:p-4.5" role="dialog" aria-modal="true" aria-label="Change password">
            <div className="flex items-start justify-between mb-4 [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-[17px] [&_h2]:font-[650]">
              <div><h2>Change password</h2></div>
              <button className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed" onClick={() => setPwOpen(false)} aria-label="Close" data-tw-admin-icon-button="" ><X size={18} /></button>
            </div>
            <form className="flex flex-col gap-3.5 [&_label]:flex [&_label]:flex-col [&_label]:gap-1.5 [&_label]:text-admin-text [&_label]:text-[13px] [&_label]:font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_textarea]:w-full [&_textarea]:min-h-[38px] [&_textarea]:py-2 [&_textarea]:px-[11px] [&_textarea]:border [&_textarea]:border-admin-border [&_textarea]:rounded-md [&_textarea]:outline-none [&_textarea]:text-admin-ink [&_textarea]:bg-admin-white [&_textarea]:text-[13px] [&_textarea]:resize-y [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_textarea:focus]:border-admin-ink [&_textarea:focus]:shadow-[0_0_0_3px_#142a431f] [&_input[type=checkbox]]:w-4 [&_input[type=checkbox]]:h-4 [&_input[type=checkbox]]:min-h-4 [&_input[type=checkbox]]:flex-[0_0_16px] [&_input[type=checkbox]]:m-0 [&_input[type=checkbox]]:p-0 [&_input[type=checkbox]]:accent-admin-ink [&_[data-tw-admin-image-input]]:hidden [&_[data-tw-homepage-visibility-toggle]]:inline-flex [&_[data-tw-homepage-visibility-toggle]]:flex-row [&_[data-tw-homepage-visibility-toggle]]:items-center [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:min-h-[15px] [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:p-0 [&_[data-tw-homepage-visibility-toggle]_input[type=checkbox]]:border-0 gap-3" onSubmit={submitPassword}>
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
              <div className="flex justify-end gap-2 mt-4.5" data-tw-admin-modal-actions="" >
                <button type="button" className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" onClick={() => setPwOpen(false)} data-tw-admin-button="" >Cancel</button>
                <button type="submit" className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" disabled={pwBusy} data-tw-admin-button="" >{pwBusy ? 'Updating…' : 'Update password'}</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
