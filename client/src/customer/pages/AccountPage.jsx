import {
  Bell, Check, Heart, LogOut, MapPin, Star, Ticket, UserRound, LifeBuoy, ChevronRight,
} from "lucide-react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Link, useNavigate } from "react-router-dom";
import ProfileAvatar from "../../components/ui/ProfileAvatar.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { customerService } from "../../services/customerService.js";
import { formatDate, resolveMediaUrl } from "../../utils/format.js";
import { AccountShell } from "../components/AccountShell.jsx";
import { listOf, profileSteps } from "../../utils/customerUtils.js";

const SHORTCUTS = [
  { to: "/bookings", icon: Ticket, title: "My bookings", text: "Check dates, status and invoices" },
  { to: "/wishlist", icon: Heart, title: "Saved stays", text: "Hotels you saved for later" },
  { to: "/reviews", icon: Star, title: "Reviews", text: "Rate stays you have completed" },
  { to: "/notifications", icon: Bell, title: "Notifications", text: "Booking and account updates" },
  { to: "/support", icon: LifeBuoy, title: "Help and support", text: "Raise or follow up a ticket" },
];

export default function AccountPage() {
  const auth = useAuth("customer");
  const navigate = useNavigate();
  const user = auth.user;
  const [addressCount, setAddressCount] = useState(null);

  useEffect(() => {
    let alive = true;
    customerService
      .listAddresses()
      .then((res) => alive && setAddressCount(listOf(res).length))
      .catch(() => alive && setAddressCount(null));
    return () => {
      alive = false;
    };
  }, []);

  const signOut = async () => {
    await auth.logout();
    toast.success("You have signed out.");
    navigate("/", { replace: true });
  };

  const steps = profileSteps(user, addressCount ?? 0).filter(
    (step) => step.id !== "address" || addressCount !== null,
  );
  const done = steps.filter((step) => step.done).length;
  const pending = steps.filter((step) => !step.done);
  const firstName = user?.name?.trim().split(/\s+/)[0] || "traveller";

  return (
    <AccountShell
      title={`Welcome back, ${firstName}`}
      description="Everything about your stays and your details, in one place."
      actions={
        <button className="huw-btn line sm" type="button" onClick={signOut}>
          <LogOut size={14} /> Sign out
        </button>
      }
    >
      <div className="account-grid">
        <article className="account-card-lg">
          <ProfileAvatar
            imageUrl={resolveMediaUrl(user?.profileImage?.url)}
            name={user?.name}
            alt={`${user?.name || "Your"} profile photo`}
            iconSize={30}
            className="account-card-avatar"
          />
          <div className="account-card-body">
            <h2>{user?.name}</h2>
            <dl>
              <div>
                <dt>Email</dt>
                <dd>
                  {user?.email || "Not added"}
                  {user?.email && (
                    <span className={`verify-chip ${user.emailVerified ? "ok" : "todo"}`}>
                      {user.emailVerified ? "Verified" : "Not verified"}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt>Mobile</dt>
                <dd>
                  {user?.mobile ? `+91 ${user.mobile}` : "Not added"}
                  {user?.mobile && (
                    <span className={`verify-chip ${user.mobileVerified ? "ok" : "todo"}`}>
                      {user.mobileVerified ? "Verified" : "Not verified"}
                    </span>
                  )}
                </dd>
              </div>
              {user?.createdAt && (
                <div>
                  <dt>Member since</dt>
                  <dd>{formatDate(user.createdAt)}</dd>
                </div>
              )}
            </dl>
            <Link className="huw-btn navy sm" to="/profile">
              <UserRound size={14} /> Edit profile
            </Link>
          </div>
        </article>

        <aside className="account-card-lg account-progress" aria-label="Profile completion">
          <h2>
            {pending.length ? "Finish setting up" : "Your profile is complete"}
          </h2>
          <div
            className="progress-bar"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={steps.length}
            aria-valuenow={done}
            aria-label={`${done} of ${steps.length} steps done`}
          >
            <span style={{ width: `${(done / steps.length) * 100}%` }} />
          </div>
          <p className="progress-count">
            {done} of {steps.length} steps done
          </p>
          <ul className="step-list">
            {steps.map((step) => (
              <li key={step.id} className={step.done ? "is-done" : ""}>
                <span className="step-mark" aria-hidden="true">
                  {step.done && <Check size={12} />}
                </span>
                {step.done ? (
                  <span>{step.label}</span>
                ) : (
                  <Link to={step.to}>
                    {step.label} <ChevronRight size={13} aria-hidden="true" />
                  </Link>
                )}
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <nav className="account-tiles" aria-label="Account shortcuts">
        {SHORTCUTS.map(({ to, icon: Icon, title, text }) => (
          <Link key={to} to={to}>
            <Icon size={20} aria-hidden="true" />
            <span>
              <b>{title}</b>
              <small>{text}</small>
            </span>
          </Link>
        ))}
        <Link to="/addresses">
          <MapPin size={20} aria-hidden="true" />
          <span>
            <b>Addresses</b>
            <small>
              {addressCount === null
                ? "Manage saved addresses"
                : addressCount
                  ? `${addressCount} saved`
                  : "No address saved yet"}
            </small>
          </span>
        </Link>
      </nav>
    </AccountShell>
  );
}