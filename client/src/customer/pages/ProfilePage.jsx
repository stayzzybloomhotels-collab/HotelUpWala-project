import { Check, Eye, EyeOff, ImagePlus, KeyRound, ShieldCheck, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { PageLoader } from "../../components/ui/LoadingState.jsx";
import ProfileAvatar from "../../components/ui/ProfileAvatar.jsx";
import { useAuth } from "../../context/AuthContext.jsx";
import { authApi } from "../../services/authService.js";
import { customerService } from "../../services/customerService.js";
import { extractError, resolveMediaUrl } from "../../utils/format.js";
import { AccountShell } from "../components/AccountShell.jsx";
import { normalizeMobile, passwordChecks } from "../../utils/customerUtils.js";

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const EMPTY_PW = { currentPassword: "", newPassword: "", confirmPassword: "" };

const toForm = (data) => ({
  name: data?.name || "",
  email: data?.email || "",
  mobile: data?.mobile || "",
});

function VerifyChip({ verified }) {
  return (
    <span className={`verify-chip ${verified ? "ok" : "todo"}`}>
      {verified ? <Check size={11} aria-hidden="true" /> : null}
      {verified ? "Verified" : "Not verified"}
    </span>
  );
}

function PasswordField({ label, value, onChange, autoComplete, describedBy, invalid }) {
  const [shown, setShown] = useState(false);
  return (
    <label className="pw-field">
      {label}
      <span className="pw-input">
        <input
          className="huw-input"
          type={shown ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete={autoComplete}
          aria-describedby={describedBy}
          aria-invalid={invalid || undefined}
          required
        />
        <button
          type="button"
          className="pw-toggle"
          onClick={() => setShown((s) => !s)}
          aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
          aria-pressed={shown}
        >
          {shown ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    </label>
  );
}

export function ProfilePage() {
  const auth = useAuth("customer");
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(toForm());
  const [pwForm, setPwForm] = useState(EMPTY_PW);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);
  const [photoProgress, setPhotoProgress] = useState(null);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [touched, setTouched] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await customerService.getProfile();
      setProfile(data);
      setForm(toForm(data));
    } catch (err) {
      setError(extractError(err, "Your profile could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const mobileValue = normalizeMobile(form.mobile);
  const problems = useMemo(
    () => ({
      name: form.name.trim().length < 2 ? "Enter your full name (at least 2 characters)." : "",
      email: /^\S+@\S+\.\S+$/.test(form.email.trim()) ? "" : "Enter a valid email address.",
      mobile: mobileValue ? "" : "Enter a valid 10-digit Indian mobile number.",
    }),
    [form, mobileValue],
  );
  const hasProblems = Object.values(problems).some(Boolean);

  const original = toForm(profile);
  const changes = {
    name: form.name.trim() !== original.name,
    email: form.email.trim().toLowerCase() !== original.email,
    mobile: mobileValue !== original.mobile,
  };
  const dirty = Object.values(changes).some(Boolean);
  const contactChanged = changes.email || changes.mobile;

  const setField = (key) => (event) => {
    setForm((current) => ({ ...current, [key]: event.target.value }));
    setFormError("");
  };
  const blur = (key) => () => setTouched((current) => ({ ...current, [key]: true }));

  const save = async (event) => {
    event.preventDefault();
    setTouched({ name: true, email: true, mobile: true });
    if (hasProblems || !dirty) return;
    setSaving(true);
    setFormError("");
    try {
      const payload = {};
      if (changes.name) payload.name = form.name.trim();
      if (changes.email) payload.email = form.email.trim().toLowerCase();
      if (changes.mobile) payload.mobile = mobileValue;
      const result = await customerService.updateProfile(payload);
      setProfile(result.user);
      setForm(toForm(result.user));
      auth.setUser(result.user);
      setTouched({});
      toast.success(
        result.verificationRequired?.length
          ? `Saved. Verify your new ${result.verificationRequired.join(" and ")}.`
          : "Profile saved.",
      );
    } catch (err) {
      setFormError(extractError(err, "Profile changes could not be saved."));
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (event) => {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      toast.error("Choose a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      toast.error("That photo is over 5 MB. Choose a smaller one.");
      return;
    }
    setPhotoProgress(0);
    try {
      const res = await customerService.uploadProfileImage(file, (e) => {
        if (e.total) setPhotoProgress(Math.round((e.loaded / e.total) * 100));
      });
      const updated = res.user || {
        ...(auth.user || profile || {}),
        profileImage: res.profileImage,
      };
      setProfile((current) => ({ ...current, ...updated }));
      auth.setUser(updated);
      toast.success("Profile photo updated.");
    } catch (err) {
      toast.error(extractError(err, "The photo could not be uploaded."));
    } finally {
      setPhotoProgress(null);
    }
  };

  const checks = passwordChecks(pwForm.newPassword);
  const pwMismatch = Boolean(pwForm.confirmPassword) && pwForm.newPassword !== pwForm.confirmPassword;
  const pwSame =
    Boolean(pwForm.newPassword) && pwForm.newPassword === pwForm.currentPassword;
  const pwReady =
    Boolean(pwForm.currentPassword) &&
    checks.every((c) => c.ok) &&
    pwForm.newPassword === pwForm.confirmPassword &&
    !pwSame;

  const changePassword = async (event) => {
    event.preventDefault();
    if (!pwReady) return;
    setPwBusy(true);
    try {
      await authApi.changePassword("customer", {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      toast.success("Password updated. Your other devices were signed out.");
      setPwForm(EMPTY_PW);
    } catch (err) {
      toast.error(extractError(err, "The password could not be changed."));
    } finally {
      setPwBusy(false);
    }
  };

  if (loading) return <PageLoader message="Loading your profile..." />;

  const showError = (key) => (touched[key] && problems[key] ? problems[key] : "");
  const unverified = profile && (!profile.emailVerified || !profile.mobileVerified);

  return (
    <AccountShell
      title="Profile"
      description="These details are used on your bookings and to reach you about your stay."
    >
      {error && <ErrorState message={error} onRetry={load} />}

      <section className="account-panel photo-panel" aria-labelledby="photo-h">
        <ProfileAvatar
          imageUrl={resolveMediaUrl(profile?.profileImage?.url)}
          name={profile?.name}
          alt={`${profile?.name || "Your"} profile photo`}
          iconSize={30}
          className="photo-avatar"
        />
        <div className="photo-body">
          <h2 id="photo-h">Profile photo</h2>
          <p>JPG, PNG or WebP, up to 5 MB. A clear face photo helps hosts recognise you.</p>
          <label className={`huw-btn line sm photo-pick${photoProgress !== null ? " is-busy" : ""}`}>
            <ImagePlus size={14} aria-hidden="true" />
            {photoProgress !== null
              ? `Uploading ${photoProgress}%`
              : profile?.profileImage?.url
                ? "Change photo"
                : "Upload photo"}
            <input
              type="file"
              accept={PHOTO_TYPES.join(",")}
              onChange={uploadPhoto}
              disabled={photoProgress !== null}
            />
          </label>
          {photoProgress !== null && (
            <div className="progress-bar slim" aria-hidden="true">
              <span style={{ width: `${photoProgress}%` }} />
            </div>
          )}
        </div>
      </section>

      <form className="account-panel account-form" onSubmit={save} noValidate>
        <h2>Personal details</h2>
        {formError && (
          <p className="form-alert" role="alert">
            {formError}
          </p>
        )}
        <label>
          Full name
          <input
            className="huw-input"
            value={form.name}
            onChange={setField("name")}
            onBlur={blur("name")}
            autoComplete="name"
            aria-invalid={Boolean(showError("name")) || undefined}
            aria-describedby="name-err"
            required
          />
          <span className="field-error" id="name-err" role="alert">
            {showError("name")}
          </span>
        </label>
        <label>
          <span className="label-row">
            Email
            {profile && !changes.email && <VerifyChip verified={profile.emailVerified} />}
          </span>
          <input
            className="huw-input"
            type="email"
            value={form.email}
            onChange={setField("email")}
            onBlur={blur("email")}
            autoComplete="email"
            aria-invalid={Boolean(showError("email")) || undefined}
            aria-describedby="email-err"
            required
          />
          <span className="field-error" id="email-err" role="alert">
            {showError("email")}
          </span>
        </label>
        <label>
          <span className="label-row">
            Mobile
            {profile && !changes.mobile && <VerifyChip verified={profile.mobileVerified} />}
          </span>
          <span className="phone-input">
            <span className="phone-prefix" aria-hidden="true">
              +91
            </span>
            <input
              className="huw-input"
              type="tel"
              inputMode="numeric"
              value={form.mobile}
              onChange={setField("mobile")}
              onBlur={blur("mobile")}
              autoComplete="tel-national"
              aria-invalid={Boolean(showError("mobile")) || undefined}
              aria-describedby="mobile-err"
              required
            />
          </span>
          <span className="field-error" id="mobile-err" role="alert">
            {showError("mobile")}
          </span>
        </label>

        {contactChanged && (
          <p className="form-note">
            <ShieldCheck size={15} aria-hidden="true" />
            Changing your email or mobile number means you will need to verify the new one.
          </p>
        )}
        {unverified && !contactChanged && (
          <p className="form-note">
            <ShieldCheck size={15} aria-hidden="true" />
            <span>
              Some contact details are not verified yet.{" "}
              <Link to="/verify-account">Verify now</Link>
            </span>
          </p>
        )}

        <div className="form-actions">
          <button className="huw-btn" type="submit" disabled={saving || !dirty}>
            {saving ? "Saving…" : "Save changes"}
          </button>
          {dirty && !saving && (
            <button
              className="huw-btn line"
              type="button"
              onClick={() => {
                setForm(toForm(profile));
                setTouched({});
                setFormError("");
              }}
            >
              Discard changes
            </button>
          )}
        </div>
      </form>

      <form className="account-panel account-form" onSubmit={changePassword} noValidate>
        <h2>
          <KeyRound size={18} aria-hidden="true" /> Password
        </h2>
        <p className="panel-hint">
          Changing your password signs you out on every other device.
        </p>
        <PasswordField
          label="Current password"
          value={pwForm.currentPassword}
          onChange={(v) => setPwForm({ ...pwForm, currentPassword: v })}
          autoComplete="current-password"
        />
        <PasswordField
          label="New password"
          value={pwForm.newPassword}
          onChange={(v) => setPwForm({ ...pwForm, newPassword: v })}
          autoComplete="new-password"
          describedBy="pw-rules"
          invalid={pwSame}
        />
        <ul className="pw-rules" id="pw-rules" aria-label="Password requirements">
          {checks.map((check) => (
            <li key={check.id} className={check.ok ? "ok" : ""}>
              {check.ok ? <Check size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />}
              {check.label}
              <span className="sr-only">{check.ok ? " (met)" : " (not met)"}</span>
            </li>
          ))}
        </ul>
        {pwSame && (
          <p className="field-error" role="alert">
            Your new password must be different from the current one.
          </p>
        )}
        <PasswordField
          label="Confirm new password"
          value={pwForm.confirmPassword}
          onChange={(v) => setPwForm({ ...pwForm, confirmPassword: v })}
          autoComplete="new-password"
          describedBy="pw-match"
          invalid={pwMismatch}
        />
        <p className="field-error" id="pw-match" role="alert">
          {pwMismatch ? "The two passwords do not match." : ""}
        </p>
        <div className="form-actions">
          <button className="huw-btn navy" type="submit" disabled={pwBusy || !pwReady}>
            {pwBusy ? "Updating…" : "Update password"}
          </button>
        </div>
      </form>
    </AccountShell>
  );
}