import { useEffect, useState } from 'react';
import { Save, Settings as SettingsIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminService } from '../../../services/adminService.js';
import ErrorState from '../../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../../components/ui/LoadingState.jsx';
import { extractError } from '../../../utils/format.js';

const settingFields = [
  ['taxLabel', 'Tax label', 'text'],
  ['holdMinutes', 'Payment hold (minutes)', 'number'],
  ['settlementDelayDays', 'Settlement delay (days)', 'number'],
  ['minPayoutAmount', 'Minimum payout (INR)', 'number'],
  ['maxStayNights', 'Maximum stay (nights)', 'number'],
  ['maxAdvanceDays', 'Maximum advance booking (days)', 'number'],
  ['maxRoomsPerBooking', 'Maximum rooms per booking', 'number'],
  ['inventoryHorizonDays', 'Inventory horizon (days)', 'number'],
  ['requireVerifiedContactToBook', 'Require verified contact to book', 'boolean'],
  ['reviewAutoApprove', 'Automatically approve reviews', 'boolean'],
  ['reviewWindowDays', 'Review window (days)', 'number'],
];

function settingsObject(value) {
  if (!value || typeof value !== 'object') return {};
  return value;
}

export default function AdminSettingsPage() {
  const [values, setValues] = useState({});
  const [commission, setCommission] = useState('');
  const [taxSlabs, setTaxSlabs] = useState('[]');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    adminService.getSettings().then((result) => {
      if (!active) return;
      const settings = settingsObject(result);
      setValues(settings);
      const defaultCommission = settings.commissionDefaultPercent;
      setCommission(defaultCommission ?? '');
      setTaxSlabs(JSON.stringify(settings.taxSlabs || [], null, 2));
      setError('');
    }).catch((err) => { if (active) setError(extractError(err, 'Could not load platform settings.')); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  async function saveSettings(event) {
    event.preventDefault();
    if (!window.confirm('Apply the updated platform pricing, tax and booking settings?')) return;
    setSaving(true);
    try {
      const patch = {};
      settingFields.forEach(([key]) => {
        if (values[key] !== undefined) patch[key] = values[key];
      });
      const contact = {};
      ['phone', 'email', 'address'].forEach((key) => {
        if (values.contact?.[key] !== undefined) contact[key] = values.contact[key];
      });
      if (Object.keys(contact).length) patch.contact = contact;
      if (values.taxSlabs?.length && taxSlabs.trim()) patch.taxSlabs = JSON.parse(taxSlabs);
      await adminService.updateSettings(patch);
      toast.success('Platform settings saved');
    } catch (err) {
      toast.error(extractError(err, 'Could not save settings.'));
    } finally { setSaving(false); }
  }
  async function saveCommission(event) {
    event.preventDefault();
    if (!window.confirm(`Set the default vendor commission to ${commission}%?`)) return;
    setSaving(true);
    try {
      await adminService.setDefaultCommission(Number(commission));
      toast.success('Default commission updated');
      setRevision((value) => value + 1);
    } catch (err) {
      toast.error(extractError(err, 'Could not update commission.'));
    } finally { setSaving(false); }
  }

  if (loading) return <div className="admin-page"><PageLoader message="Loading platform settings…" /></div>;
  if (error) return <div className="admin-page"><ErrorState message={error} onRetry={() => setRevision((value) => value + 1)} /></div>;

  const fields = settingFields.filter(([key]) => values[key] !== undefined);
  const contactFields = ['phone', 'email', 'address'].filter((key) => values.contact?.[key] !== undefined);
  return <section className="admin-page">
    <div className="admin-page-heading"><div><span className="admin-eyebrow">CONFIGURATION</span><h1>Platform settings</h1><p>Manage operating defaults and marketplace configuration.</p></div></div>
    <div className="admin-settings-grid">
      <form className="admin-panel admin-settings-panel" onSubmit={saveCommission}><div className="admin-panel-title"><div className="admin-settings-icon"><SettingsIcon size={19} /><div><h2>Marketplace commission</h2><p>Default commission applied to new vendor accounts.</p></div></div></div><label className="admin-field">Default commission (%)<input type="number" min="0" max="100" step="0.1" required value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="e.g. 12" /><small>Use a value between 0 and 100. Existing custom vendor rates are not overwritten.</small></label><div className="admin-modal-actions"><button className="admin-button primary" disabled={saving}><Save size={16} />{saving ? 'Saving…' : 'Save commission'}</button></div></form>
      <form className="admin-panel admin-settings-panel" onSubmit={saveSettings}><div className="admin-panel-title"><div><div className="admin-settings-icon"><SettingsIcon size={19} /><div><h2>General settings</h2><p>Configuration values provided by the backend.</p></div></div></div></div>
        <div className="admin-settings-fields">
          {fields.map(([key, label, type]) => (
            <label className="admin-field" key={key}>
              {label}
              {type === 'boolean' ? (
                <select value={String(values[key])} onChange={(e) => setValues({ ...values, [key]: e.target.value === 'true' })}>
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </select>
              ) : (
                <input
                  type={type === 'number' ? 'number' : 'text'}
                  value={values[key]}
                  onChange={(e) => setValues({ ...values, [key]: type === 'number' ? Number(e.target.value) : e.target.value })}
                />
              )}
            </label>
          ))}
          {contactFields.map((key) => <label className="admin-field" key={`contact-${key}`}>Contact {key}<input type={key === 'email' ? 'email' : 'text'} value={values.contact[key]} onChange={(e) => setValues({ ...values, contact: { ...values.contact, [key]: e.target.value } })} /></label>)}
        </div>
        <label className="admin-field">Tax slabs (JSON)<textarea className="admin-settings-json" rows={6} value={taxSlabs} onChange={(e) => setTaxSlabs(e.target.value)} /></label>
        <div className="admin-modal-actions"><button className="admin-button primary" disabled={saving}><Save size={16} />{saving ? 'Saving…' : 'Save settings'}</button></div>
      </form>
    </div>
  </section>;
}
