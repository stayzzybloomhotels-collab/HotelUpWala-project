import { Briefcase, Home, MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import ErrorState from "../../components/ui/ErrorState.jsx";
import { PageLoader } from "../../components/ui/LoadingState.jsx";
import { customerService } from "../../services/customerService.js";
import { extractError } from "../../utils/format.js";
import { AccountShell } from "../components/AccountShell.jsx";
import {
  MAX_SAVED_ADDRESSES,
  emptyAddress,
  isValidPin,
  listOf,
  valueOf,
} from "../../utils/customerUtils.js";

const LABELS = ["Home", "Work", "Other"];

const labelIcon = (label = "") => {
  const key = label.trim().toLowerCase();
  if (key === "home") return Home;
  if (key === "work" || key === "office") return Briefcase;
  return MapPin;
};

const lineOf = (address) =>
  [address.line1, address.line2].filter(Boolean).join(", ");
const areaOf = (address) =>
  [address.city, address.state].filter(Boolean).join(", ") +
  (address.postalCode ? ` ${address.postalCode}` : "");

export function AddressesPage() {
  const [addresses, setAddresses] = useState([]);
  const [form, setForm] = useState(emptyAddress);
  const [editing, setEditing] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [confirmId, setConfirmId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [workingId, setWorkingId] = useState("");
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [pinTouched, setPinTouched] = useState(false);
  const formRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setAddresses(listOf(await customerService.listAddresses()));
    } catch (err) {
      setError(extractError(err, "Your saved addresses could not be loaded."));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const atLimit = addresses.length >= MAX_SAVED_ADDRESSES && !editing;
  const formOpen = showForm || (!loading && !error && addresses.length === 0);

  const openForm = (address) => {
    setConfirmId("");
    setFormError("");
    setPinTouched(false);
    if (address) {
      setEditing(valueOf(address));
      setForm({ ...emptyAddress, ...address });
    } else {
      setEditing("");
      setForm(emptyAddress);
    }
    setShowForm(true);
    requestAnimationFrame(() => {
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      formRef.current?.querySelector("input[name=line1]")?.focus({ preventScroll: true });
    });
  };
  const closeForm = () => {
    setShowForm(false);
    setEditing("");
    setForm(emptyAddress);
    setFormError("");
    setPinTouched(false);
  };

  const setField = (key) => (event) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  const pinError = pinTouched && !isValidPin(form.postalCode) ? "Enter a 6-digit PIN code." : "";

  const submit = async (event) => {
    event.preventDefault();
    setPinTouched(true);
    if (!isValidPin(form.postalCode)) return;
    setBusy(true);
    setFormError("");
    try {
      const payload = {
        label: form.label?.trim() || undefined,
        line1: form.line1.trim(),
        line2: form.line2?.trim() || undefined,
        city: form.city.trim(),
        state: form.state.trim(),
        postalCode: form.postalCode.trim(),
        country: form.country?.trim() || "India",
        isDefault: Boolean(form.isDefault),
      };
      if (editing) await customerService.updateAddress(editing, payload);
      else await customerService.addAddress(payload);
      toast.success(editing ? "Address updated." : "Address added.");
      closeForm();
      await load();
    } catch (err) {
      setFormError(extractError(err, "The address could not be saved."));
    } finally {
      setBusy(false);
    }
  };

  const makeDefault = async (address) => {
    setWorkingId(valueOf(address));
    try {
      await customerService.updateAddress(valueOf(address), { isDefault: true });
      toast.success("Default address changed.");
      await load();
    } catch (err) {
      toast.error(extractError(err, "The default address could not be changed."));
    } finally {
      setWorkingId("");
    }
  };

  const remove = async (address) => {
    setWorkingId(valueOf(address));
    try {
      await customerService.deleteAddress(valueOf(address));
      if (editing === valueOf(address)) closeForm();
      setConfirmId("");
      toast.success("Address removed.");
      await load();
    } catch (err) {
      toast.error(extractError(err, "The address could not be removed."));
    } finally {
      setWorkingId("");
    }
  };

  return (
    <AccountShell
      title="Addresses"
      description={
        addresses.length
          ? `${addresses.length} of ${MAX_SAVED_ADDRESSES} saved. Your default address is used first.`
          : "Save the places you book from or want invoices sent to."
      }
      actions={
        !loading &&
        !error && (
          <button
            className="huw-btn sm"
            type="button"
            onClick={() => openForm()}
            disabled={atLimit}
            title={atLimit ? `You can save up to ${MAX_SAVED_ADDRESSES} addresses` : undefined}
          >
            <Plus size={14} aria-hidden="true" /> Add address
          </button>
        )
      }
    >
      {loading ? (
        <PageLoader message="Loading addresses..." />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : (
        <>
          {atLimit && (
            <p className="form-note">
              You have saved {MAX_SAVED_ADDRESSES} addresses, the most we can keep. Remove one to
              add another.
            </p>
          )}

          {addresses.length > 0 && (
            <ul className="address-grid">
              {addresses.map((address) => {
                const id = valueOf(address);
                const Icon = labelIcon(address.label);
                const confirming = confirmId === id;
                const working = workingId === id;
                return (
                  <li
                    key={id}
                    className={`address-tile${address.isDefault ? " is-default" : ""}${
                      editing === id ? " is-editing" : ""
                    }`}
                  >
                    <div className="address-tile-head">
                      <span className="address-icon" aria-hidden="true">
                        <Icon size={16} />
                      </span>
                      <h2>{address.label || "Saved address"}</h2>
                      {address.isDefault && <span className="tag">Default</span>}
                    </div>
                    <address>
                      <span>{lineOf(address)}</span>
                      <span>{areaOf(address)}</span>
                      {address.country && <span>{address.country}</span>}
                    </address>
                    <div className="address-actions">
                      {confirming ? (
                        <>
                          <span className="confirm-text">Remove this address?</span>
                          <button
                            className="text-button danger-text"
                            type="button"
                            onClick={() => remove(address)}
                            disabled={working}
                          >
                            {working ? "Removing…" : "Yes, remove"}
                          </button>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => setConfirmId("")}
                          >
                            Keep it
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            className="text-button"
                            type="button"
                            onClick={() => openForm(address)}
                            aria-label={`Edit ${address.label || "address"}`}
                          >
                            <Pencil size={14} aria-hidden="true" /> Edit
                          </button>
                          {!address.isDefault && (
                            <button
                              className="text-button"
                              type="button"
                              onClick={() => makeDefault(address)}
                              disabled={working}
                              aria-label={`Make ${address.label || "this address"} the default`}
                            >
                              <Star size={14} aria-hidden="true" />
                              {working ? "Saving…" : "Make default"}
                            </button>
                          )}
                          <button
                            className="text-button danger-text"
                            type="button"
                            onClick={() => setConfirmId(id)}
                            aria-label={`Remove ${address.label || "address"}`}
                          >
                            <Trash2 size={14} aria-hidden="true" /> Remove
                          </button>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {formOpen && !atLimit && (
            <form
              ref={formRef}
              className="account-panel account-form address-form"
              onSubmit={submit}
              aria-labelledby="address-form-h"
            >
              <h2 id="address-form-h">{editing ? "Edit address" : "New address"}</h2>
              {formError && (
                <p className="form-alert" role="alert">
                  {formError}
                </p>
              )}
              <div className="label-chips" role="group" aria-label="Address type">
                {LABELS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    className={form.label === label ? "on" : ""}
                    aria-pressed={form.label === label}
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        label: current.label === label ? "" : label,
                      }))
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="account-form-grid">
                <label className="span-2">
                  Address line 1
                  <input
                    className="huw-input"
                    name="line1"
                    value={form.line1}
                    onChange={setField("line1")}
                    minLength={3}
                    autoComplete="address-line1"
                    placeholder="House or flat number, street"
                    required
                  />
                </label>
                <label className="span-2">
                  Address line 2 (optional)
                  <input
                    className="huw-input"
                    value={form.line2}
                    onChange={setField("line2")}
                    autoComplete="address-line2"
                    placeholder="Landmark, area"
                  />
                </label>
                <label>
                  City
                  <input
                    className="huw-input"
                    value={form.city}
                    onChange={setField("city")}
                    minLength={2}
                    autoComplete="address-level2"
                    required
                  />
                </label>
                <label>
                  State
                  <input
                    className="huw-input"
                    value={form.state}
                    onChange={setField("state")}
                    minLength={2}
                    autoComplete="address-level1"
                    required
                  />
                </label>
                <label>
                  PIN code
                  <input
                    className="huw-input"
                    inputMode="numeric"
                    maxLength={6}
                    value={form.postalCode}
                    onChange={(e) =>
                      setForm({ ...form, postalCode: e.target.value.replace(/\D/g, "") })
                    }
                    onBlur={() => setPinTouched(true)}
                    autoComplete="postal-code"
                    aria-invalid={Boolean(pinError) || undefined}
                    aria-describedby="pin-err"
                    required
                  />
                  <span className="field-error" id="pin-err" role="alert">
                    {pinError}
                  </span>
                </label>
                <label>
                  Country
                  <input
                    className="huw-input"
                    value={form.country}
                    onChange={setField("country")}
                    autoComplete="country-name"
                  />
                </label>
              </div>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={Boolean(form.isDefault)}
                  onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                />
                Use as my default address
              </label>
              <div className="form-actions">
                <button className="huw-btn" type="submit" disabled={busy}>
                  {busy ? "Saving…" : editing ? "Save changes" : "Save address"}
                </button>
                {(addresses.length > 0 || editing) && (
                  <button className="huw-btn line" type="button" onClick={closeForm}>
                    Cancel
                  </button>
                )}
              </div>
            </form>
          )}
        </>
      )}
    </AccountShell>
  );
}