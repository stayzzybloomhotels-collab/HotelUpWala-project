import {
  Bell,
  Heart,
  LifeBuoy,
  MapPin,
  Star,
  Ticket,
  UserRound,
  LayoutGrid,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import ProfileAvatar from "../../components/ui/ProfileAvatar.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { resolveMediaUrl } from "../../utils/format.js";

const ACCOUNT_LINKS = [
  { to: "/account", label: "Overview", icon: LayoutGrid, end: true },
  { to: "/profile", label: "Profile", icon: UserRound },
  { to: "/addresses", label: "Addresses", icon: MapPin },
  { to: "/bookings", label: "My bookings", icon: Ticket },
  { to: "/wishlist", label: "Saved stays", icon: Heart },
  { to: "/reviews", label: "Reviews", icon: Star },
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/support", label: "Help and support", icon: LifeBuoy },
];

/**
 * Shared frame for every account page: a signed-in summary, a section menu
 * (a sidebar on desktop, a scrolling tab row on phones) and the page body.
 */
export function AccountShell({ title, description, actions, children }) {
  const auth = useAuth("customer");
  const user = auth.user;
  return (
    <section className="page-section wrap account-shell">
      <aside className="account-side" aria-label="Account">
        <div className="account-who">
          <ProfileAvatar
            imageUrl={resolveMediaUrl(user?.profileImage?.url)}
            name={user?.name}
            iconSize={22}
            className="account-who-avatar"
          />
          <div>
            <strong>{user?.name || "Your account"}</strong>
            <span>{user?.email}</span>
          </div>
        </div>
        <nav className="account-menu">
          {ACCOUNT_LINKS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}>
              <Icon size={16} aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="account-main">
        <header className="account-head">
          <div>
            <h1>{title}</h1>
            {description && <p>{description}</p>}
          </div>
          {actions && <div className="account-head-actions">{actions}</div>}
        </header>
        {children}
      </div>
    </section>
  );
}

export default AccountShell;