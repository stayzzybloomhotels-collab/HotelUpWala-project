import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Heart,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  Ticket,
  UserRound,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import toast from "react-hot-toast";
import { useAuth } from "../../context/AuthContext.jsx";
import { authApi } from "../../services/authService.js";
import { extractError } from "../../utils/format.js";
import { returnToPath } from "../utils/customerUtils.js";
import BrandLogo from "../../components/ui/BrandLogo.jsx";
import heroImage from "../../assets/customer/hotel-lobby-deco-canberra.jpg";
import {
  forgotPasswordSchema,
  loginSchema,
  registerCustomerSchema,
  resetPasswordSchema,
} from "../../validations/schemas.js";
import "../../styles/customer/auth.css";

const schemaMessage = (schema, values) => {
  const result = schema.safeParse(values);
  return result.success
    ? ""
    : result.error.issues[0]?.message || "Check the information you entered.";
};

const PERKS = [
  { Icon: Heart, text: "Save the stays you love" },
  { Icon: Ticket, text: "Manage every booking in one place" },
  { Icon: ShieldCheck, text: "Secure, verified sign-in" },
];

function AuthShell({ eyebrow, title, description, children, footer, variant = "" }) {
  return (
    <section
      className={`au-page${variant ? ` au-${variant}` : ""}`}
      style={{ "--au-hero": `url(${heroImage})` }}
    >
      <div className="au-card">
        <aside className="au-art">
          <div className="au-art-inner">
            <span className="au-mark">HU</span>
            <span className="au-art-eyebrow">HotelUpWala</span>
            <h1>Make room for a little wonder.</h1>
            <p>Your next lovely stay is closer than you think.</p>
            <ul className="au-perks">
              {PERKS.map(({ Icon, text }) => (
                <li key={text}>
                  <span><Icon size={16} /></span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <div className="au-art-bottom">
            <ShieldCheck size={16} /> Trusted hotel partners, thoughtful stays.
          </div>
        </aside>
        <div className="au-panel">
          <div className="au-panel-inner">
            {(variant === "login" || variant === "register") && (
              <div className="au-card-brand">
                <BrandLogo variant="header" />
              </div>
            )}
            <span className="au-eyebrow">{eyebrow}</span>
            <h2>{title}</h2>
            {description && <p className="au-intro">{description}</p>}
            {children}
            {footer && <div className="auth-footer">{footer}</div>}
          </div>
        </div>
      </div>
    </section>
  );
}

const STRENGTH_LABELS = ["Too short", "Weak", "Okay", "Good", "Strong"];

function passwordStrength(value) {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Za-z]/.test(value) && /\d/.test(value)) score += 1;
  if (value.length >= 12) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  return score;
}

function PasswordInput({
  label,
  value,
  onChange,
  autoComplete = "new-password",
  showStrength = false,
  className = "",
}) {
  const [visible, setVisible] = useState(false);
  const strength = passwordStrength(value);
  return (
    <label className={`form-field ${className}`}>
      {label}
      <span className="password-input">
        <Lock size={17} className="password-lock" />
        <input
          type={visible ? "text" : "password"}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          required
        />
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </span>
      {showStrength && value && (
        <span className={`au-strength level-${strength}`} aria-live="polite">
          <span className="au-strength-bars" aria-hidden="true">
            <i /><i /><i /><i />
          </span>
          <b>{STRENGTH_LABELS[strength]}</b>
        </span>
      )}
    </label>
  );
}

const statusLabel = (value) =>
  value === true ? "Verified" : value === false ? "Pending" : "Not checked";
const statusTone = (value) =>
  value === true ? "ok" : value === false ? "pending" : "idle";

export default function AuthPage({ mode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const auth = useAuth("customer");
  const hasSmsSetting = typeof location.state?.smsEnabled === "boolean" || searchParams.has("smsEnabled");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [smsConfigLoaded, setSmsConfigLoaded] = useState(hasSmsSetting);
  const [smsConfigError, setSmsConfigError] = useState(false);
  const [verificationContext, setVerificationContext] = useState({
    email: location.state?.email || "",
    mobile: location.state?.mobile || "",
    maskedMobile: location.state?.maskedMobile || "",
    smsEnabled: location.state?.smsEnabled ?? (searchParams.has("smsEnabled") && searchParams.get("smsEnabled") !== "false"),
    emailVerified: location.state?.emailVerified ?? null,
    mobileVerified: location.state?.mobileVerified ?? null,
    recommendedChannel: location.state?.recommendedChannel || "email",
    notice: location.state?.notice || "",
  });
  const [accountEmail, setAccountEmail] = useState(
    location.state?.email || (searchParams.get("identifier")?.includes("@") ? searchParams.get("identifier") : ""),
  );
  const [codeRequested, setCodeRequested] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState("");
  const [form, setForm] = useState({
    name: "",
    email: "",
    mobile: "",
    identifier: location.state?.email || searchParams.get("identifier") || "",
    channel: location.state?.recommendedChannel || searchParams.get("channel") || "email",
    otp: "",
    password: "",
    confirmPassword: "",
    acceptTerms: false,
    token: searchParams.get("token") || "",
  });
  const [requestingChannel, setRequestingChannel] = useState("");
  const [resendCountdown, setResendCountdown] = useState({ email: 0, mobile: 0 });
  useEffect(() => {
    if (!Object.values(resendCountdown).some((seconds) => seconds > 0)) return undefined;
    const timer = window.setInterval(() => {
      setResendCountdown((current) => Object.fromEntries(
        Object.entries(current).map(([channel, seconds]) => [channel, Math.max(0, seconds - 1)]),
      ));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCountdown]);
  useEffect(() => {
    if (mode !== "verify" || smsConfigLoaded) return undefined;
    let active = true;
    authApi.verificationOptions("customer")
      .then(({ smsEnabled }) => {
        if (!active) return;
        setVerificationContext((current) => ({ ...current, smsEnabled: smsEnabled === true }));
        setSmsConfigError(false);
        setSmsConfigLoaded(true);
      })
      .catch(() => {
        if (!active) return;
        setSmsConfigError(true);
        setError("Mobile OTP availability could not be confirmed and is disabled for safety. Email verification remains available.");
        setSmsConfigLoaded(true);
      });
    return () => { active = false; };
  }, [mode, smsConfigLoaded]);
  const set = (key) => (event) =>
    setForm((current) => ({
      ...current,
      [key]:
        event.target.type === "checkbox"
          ? event.target.checked
          : event.target.value,
    }));
  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      if (mode === "login") {
        const message = schemaMessage(loginSchema, {
          identifier: form.identifier,
          password: form.password,
        });
        if (message) throw new Error(message);
        await auth.login({
          identifier: form.identifier.trim(),
          password: form.password,
        });
        toast.success("Welcome back.");
        navigate(returnToPath(location.state?.from), { replace: true });
      } else if (mode === "register") {
        const payload = {
          name: form.name,
          email: form.email,
          mobile: form.mobile,
          password: form.password,
          confirmPassword: form.confirmPassword,
          acceptTerms: form.acceptTerms,
        };
        const message = schemaMessage(registerCustomerSchema, payload);
        if (message) throw new Error(message);
        const data = await authApi.register("customer", {
          name: form.name.trim(),
          email: form.email.trim(),
          mobile: form.mobile.trim(),
          password: form.password,
          acceptTerms: true,
        });
        toast.success(data.message || "Registration successful. Verification is pending.");
        const account = {
          email: data.user?.email || form.email.trim(),
          mobile: data.user?.mobile || form.mobile.trim(),
          smsEnabled: data.smsEnabled !== false,
          emailVerified: false,
          mobileVerified: false,
          recommendedChannel: data.smsEnabled ? "mobile" : "email",
          notice: "Your account is not verified. Please complete verification to continue.",
        };
        setVerificationContext(account);
        setAccountEmail(account.email);
        setForm((current) => ({ ...current, identifier: account.email, channel: account.recommendedChannel, otp: "" }));
        setSmsConfigLoaded(true);
        setSmsConfigError(false);
        setCodeRequested(false);
        navigate("/verify-account", { replace: true, state: account });
      } else if (mode === "verify") {
        if (!/^\d{6}$/.test(form.otp))
          throw new Error("Enter the 6-digit code we sent you.");
        const result = await authApi.verifyOtp("customer", {
          identifier: accountEmail || form.identifier.trim(),
          channel: form.channel,
          otp: form.otp,
        });
        if (result.verified !== form.channel) {
          throw new Error("Verification was not confirmed. Please try again.");
        }
        toast.success(`${form.channel === "email" ? "Email" : "Mobile number"} verified. You can sign in.`);
        navigate("/login", { replace: true, state: { email: accountEmail } });
      } else if (mode === "forgot") {
        const message = schemaMessage(forgotPasswordSchema, {
          email: form.email,
        });
        if (message) throw new Error(message);
        await authApi.forgotPassword("customer", { email: form.email.trim() });
        toast.success(
          "If an account exists, the reset request was received. If an email doesn't arrive, delivery may be temporarily unavailable; try again later.",
        );
        setError("");
      } else if (mode === "reset") {
        const message = schemaMessage(resetPasswordSchema, {
          token: form.token,
          password: form.password,
          confirmPassword: form.confirmPassword,
        });
        if (message) throw new Error(message);
        await authApi.resetPassword("customer", {
          token: form.token,
          password: form.password,
        });
        toast.success("Password reset. You can sign in now.");
        navigate("/login", { replace: true });
      }
    } catch (err) {
      const apiError = err.response?.data?.error;
      if (mode === "login" && apiError?.code === "UNVERIFIED_ACCOUNT") {
        const context = {
          email: apiError.details?.email || "",
          maskedMobile: apiError.details?.maskedMobile || "",
          smsEnabled: apiError.details?.smsEnabled === true,
          emailVerified: apiError.details?.emailVerified ?? false,
          mobileVerified: apiError.details?.mobileVerified ?? false,
          recommendedChannel: apiError.details?.recommendedChannel || "email",
          notice: "Your account is not verified. Please complete verification to continue.",
        };
        setVerificationContext(context);
        setAccountEmail(context.email);
        setForm((current) => ({
          ...current,
          identifier: context.email,
          channel: context.recommendedChannel,
          otp: "",
        }));
        setResendCountdown({ email: 0, mobile: 0 });
        setSmsConfigLoaded(true);
        setSmsConfigError(false);
        navigate("/verify-account", { replace: true, state: context });
        return;
      }
      let message =
        err.message && !err.response ? err.message : extractError(err);
      if (mode === "register" && apiError?.code === "ALREADY_REGISTERED") {
        message = `${message}. Sign in to continue; if verification is pending, continue from the login page.`;
      }
      setError(message);
      if (err.response) toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const requestVerificationCode = async (channel) => {
    setBusy(true);
    setRequestingChannel(channel);
    setError("");
    setVerificationMessage("");
    try {
      const identifier = accountEmail || form.identifier.trim();
      if (!identifier) throw new Error("Enter the email address for this account.");
      if (channel === "mobile" && !verificationContext.smsEnabled) {
        throw new Error("Mobile OTP is temporarily unavailable.");
      }
      const response = await authApi.resendOtp("customer", {
        identifier,
        channel,
      });
      if (response.sent) {
        setForm((current) => ({ ...current, channel, otp: "" }));
        setCodeRequested(true);
        const cooldown = Number.isFinite(response.resendAfterSeconds)
          ? response.resendAfterSeconds
          : 30;
        setResendCountdown((current) => ({ ...current, [channel]: cooldown }));
        setVerificationMessage(
          `If this account is eligible, a ${channel === "email" ? "verification email" : "mobile code"} has been requested. Enter the code after it arrives.`,
        );
      }
    } catch (err) {
      const apiError = err.response?.data?.error;
      if (apiError?.code === "SMS_DISABLED") {
        setVerificationContext((current) => ({ ...current, smsEnabled: false }));
        setSmsConfigLoaded(true);
        setSmsConfigError(false);
      }
      setError(err.message && !err.response ? err.message : extractError(err));
    } finally {
      setRequestingChannel("");
      setBusy(false);
    }
  };

  if (mode === "login")
    return (
      <AuthShell
        variant="login"
        eyebrow="Welcome back"
        title="Sign in to your account."
        description="Pick up where your next journey begins."
        footer={
          <>
            New to HotelUpWala? <Link to="/register">Create an account</Link>
          </>
        }
      >
        <form className="auth-form" onSubmit={submit}>
          {searchParams.get("registered") === "1" && (
            <p className="auth-hint" role="status">
              {searchParams.get("smsEnabled") === "false"
                ? "Registration successful. Verification is pending. Phone verification is temporarily unavailable; email verification can still be requested."
                : "Registration successful. Verification is pending. Sign in after verifying your email or mobile number."}
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <label className="form-field">
            Email or mobile number
            <span className="input-icon">
              <UserRound size={17} />
              <input
                autoComplete="username"
                value={form.identifier}
                onChange={set("identifier")}
                required
              />
            </span>
          </label>
          <PasswordInput
            label="Password"
            value={form.password}
            onChange={set("password")}
            autoComplete="current-password"
          />
          <div className="form-inline">
            <span>Keep your account safe.</span>
            <Link to="/forgot-password">Forgot password?</Link>
          </div>
          <button className="huw-btn auth-submit" disabled={busy}>
            {busy ? "Signing in…" : <>Sign in <ArrowRight size={17} /></>}
          </button>
        </form>
      </AuthShell>
    );

  if (mode === "register")
    return (
      <AuthShell
        variant="register"
        eyebrow="A warm welcome"
        title="Create your account."
        description="Save your favourite stays and plan a better getaway."
        footer={
          <>
            Already with us? <Link to="/login">Sign in</Link>
          </>
        }
      >
        <form className="auth-form auth-register-form" onSubmit={submit}>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <label className="form-field">
            Full name
            <span className="input-icon">
              <UserRound size={17} />
              <input
                value={form.name}
                onChange={set("name")}
                autoComplete="name"
                required
              />
            </span>
          </label>
          <label className="form-field">
            Email address
            <span className="input-icon">
              <Mail size={17} />
              <input
                type="email"
                value={form.email}
                onChange={set("email")}
                autoComplete="email"
                required
              />
            </span>
          </label>
          <label className="form-field">
            Mobile number
            <span className="input-icon">
              <span className="country-prefix">+91</span>
              <input
                type="tel"
                value={form.mobile}
                onChange={set("mobile")}
                autoComplete="tel-national"
                placeholder="10-digit number"
                required
              />
            </span>
          </label>
          <PasswordInput
            label="Create password"
            value={form.password}
            onChange={set("password")}
            showStrength
          />
          <PasswordInput
            label="Confirm password"
            value={form.confirmPassword}
            onChange={set("confirmPassword")}
            className="auth-confirm-password"
          />
          <label className="check-row auth-terms">
            <input
              type="checkbox"
              checked={form.acceptTerms}
              onChange={set("acceptTerms")}
            />
            <span>
              I agree to the{" "}
              <Link to="/terms-conditions">Terms &amp; Conditions</Link> and{" "}
              <Link to="/privacy-policy">Privacy Policy</Link>.
            </span>
          </label>
          <button className="huw-btn auth-submit" disabled={busy}>
            {busy ? "Creating account…" : <>Create account <ArrowRight size={17} /></>}
          </button>
          <p className="auth-hint">
            <ShieldCheck size={15} /> Your account remains pending until you
            verify your email or mobile number.
          </p>
        </form>
      </AuthShell>
    );

  if (mode === "verify")
    return (
      <AuthShell
        eyebrow="Account verification"
        title="Verify your account."
        description="Choose an available method to verify your account before signing in."
        footer={
          <>
            <Link to="/login">
              <ArrowLeft size={15} /> Back to customer login
            </Link>
          </>
        }
      >
        <div className="auth-form">
          <p className="auth-hint" role="status">
            {verificationContext.notice || "Your account is not verified. Please complete verification to continue."}
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <label className="form-field">
            Registered email
            <input
              type="email"
              value={accountEmail}
              onChange={(event) => setAccountEmail(event.target.value)}
              placeholder="you@example.com"
              readOnly={Boolean(verificationContext.email)}
              required
            />
          </label>
          <p className="au-muted">
            Registered mobile: {verificationContext.maskedMobile
              || (verificationContext.mobile
                ? `+91 ${"*".repeat(Math.max(0, verificationContext.mobile.length - 4))}${verificationContext.mobile.slice(-4)}`
                : "Not available")}
          </p>
          <div className="au-status" role="status">
            <span className={`au-chip ${statusTone(verificationContext.emailVerified)}`}>
              Email: {statusLabel(verificationContext.emailVerified)}
            </span>
            <span className={`au-chip ${statusTone(verificationContext.mobileVerified)}`}>
              Mobile: {statusLabel(verificationContext.mobileVerified)}
            </span>
            <span className="au-chip info">
              Recommended: {verificationContext.recommendedChannel === "mobile" && verificationContext.smsEnabled ? "Mobile OTP" : "Email"}
            </span>
          </div>
          <button
            type="button"
            className="huw-btn auth-submit"
            onClick={() => requestVerificationCode("email")}
            disabled={busy || resendCountdown.email > 0}
          >
            {requestingChannel === "email" ? "Requesting…" : "Send Verification Email"}
          </button>
          <button
            type="button"
            className="text-button centered-action"
            onClick={() => requestVerificationCode("mobile")}
            disabled={busy || !smsConfigLoaded || !verificationContext.smsEnabled || resendCountdown.mobile > 0}
          >
            {!smsConfigLoaded
              ? "Checking Mobile OTP Availability…"
              : verificationContext.smsEnabled
              ? "Send Mobile OTP"
              : "Verify Mobile Number (OTP) — temporarily unavailable"}
          </button>
          {smsConfigError && (
            <p className="auth-hint" role="status">
              Mobile OTP availability could not be confirmed and is disabled for safety.
            </p>
          )}
          {smsConfigLoaded && !smsConfigError && !verificationContext.smsEnabled && (
            <p className="auth-hint" role="status">
              Mobile OTP is temporarily unavailable while SMS service is disabled.
            </p>
          )}
          {verificationMessage && (
            <p className="auth-hint" role="status">{verificationMessage}</p>
          )}
          {codeRequested && (
            <form className="auth-form" onSubmit={submit}>
              <label className="form-field">
                6-digit verification code
                <input
                  className="au-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={form.otp}
                  onChange={set("otp")}
                  placeholder="Enter code"
                  required
                />
              </label>
              <button className="huw-btn auth-submit" disabled={busy}>
                {busy ? "Verifying…" : `Verify ${form.channel === "email" ? "Email" : "Mobile Number"}`}
              </button>
              <button
                type="button"
                className="text-button centered-action"
                onClick={() => requestVerificationCode(form.channel)}
                disabled={busy || resendCountdown[form.channel] > 0}
              >
                {requestingChannel === form.channel
                  ? "Requesting…"
                  : form.channel === "email"
                    ? `Resend verification email${resendCountdown.email > 0 ? ` (${resendCountdown.email}s)` : ""}`
                    : `Resend SMS OTP${resendCountdown.mobile > 0 ? ` (${resendCountdown.mobile}s)` : ""}`}
              </button>
              {resendCountdown[form.channel] > 0 && (
                <p className="auth-hint" role="status">
                  You can resend this code in {resendCountdown[form.channel]} seconds.
                </p>
              )}
            </form>
          )}
        </div>
      </AuthShell>
    );

  if (mode === "forgot")
    return (
      <AuthShell
        eyebrow="Account recovery"
        title="Let’s get you back in."
        description="Enter your account email and we’ll send password reset instructions."
        footer={
          <Link to="/login">
            <ArrowLeft size={15} /> Back to sign in
          </Link>
        }
      >
        <form className="auth-form" onSubmit={submit}>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <label className="form-field">
            Email address
            <span className="input-icon">
              <Mail size={17} />
              <input
                type="email"
                value={form.email}
                onChange={set("email")}
                autoComplete="email"
                required
              />
            </span>
          </label>
          <button className="huw-btn auth-submit" disabled={busy}>
            {busy ? "Sending…" : "Send reset instructions"}
          </button>
          <p className="auth-hint">
            <KeyRound size={15} /> For your security, we never reveal whether an
            email is registered.
          </p>
        </form>
      </AuthShell>
    );

  return (
    <AuthShell
      eyebrow="Choose a new password"
      title="A fresh start."
      description="Create a new password to continue."
      footer={
        <Link to="/login">
          <ArrowLeft size={15} /> Back to sign in
        </Link>
      }
    >
      <form className="auth-form" onSubmit={submit}>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <label className="form-field">
          Reset token
          <input value={form.token} onChange={set("token")} required />
        </label>
        <PasswordInput
          label="New password"
          value={form.password}
          onChange={set("password")}
          showStrength
        />
        <PasswordInput
          label="Confirm new password"
          value={form.confirmPassword}
          onChange={set("confirmPassword")}
        />
        <p className="auth-hint">
          <CheckCircle2 size={15} /> Use at least 8 characters, including a
          letter and a number.
        </p>
        <button className="huw-btn auth-submit" disabled={busy}>
          {busy ? "Updating…" : "Reset password"}
        </button>
      </form>
    </AuthShell>
  );
}