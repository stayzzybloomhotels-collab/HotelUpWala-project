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
  ['minRoomPrice', 'Minimum nightly room price (INR)', 'number'],
  ['largePriceChangePercent', 'Price change approval threshold (%)', 'number'],
  ['maxPercentageDiscount', 'Maximum percentage discount (%)', 'number'],
  ['vendorCancellationFlagThreshold', 'Vendor cancellation review threshold', 'number'],
  ['childPolicyText', 'Child policy shown to customers', 'textarea'],
  ['extraBedPolicyText', 'Extra bed policy shown to customers', 'textarea'],
  ['maxStayNights', 'Maximum stay (nights)', 'number'],
  ['maxAdvanceDays', 'Maximum advance booking (days)', 'number'],
  ['maxRoomsPerBooking', 'Maximum rooms per booking', 'number'],
  ['inventoryHorizonDays', 'Inventory horizon (days)', 'number'],
  ['requireVerifiedContactToBook', 'Require verified contact to book', 'boolean'],
  ['reviewAutoApprove', 'Automatically approve reviews', 'boolean'],
  ['reviewWindowDays', 'Review window (days)', 'number'],
];
const settingBounds = {
  minRoomPrice: [1, 1000000],
  largePriceChangePercent: [1, 100],
  maxPercentageDiscount: [1, 50],
  vendorCancellationFlagThreshold: [2, 100],
};

function settingsObject(value) {
  if (!value || typeof value !== 'object') return {};
  return value;
}

function formatTaxSlabs(slabs = []) {
  return slabs.map((slab) => `${slab.upTo === undefined ? '*' : slab.upTo}: ${slab.ratePercent}`).join('\n');
}

function parseTaxSlabs(value) {
  const text = value.trim();
  if (!text) return [];
  if (text.startsWith('[')) return JSON.parse(text);
  return text.split(/\r?\n/).map((line, index) => {
    const [cap, rate, ...extra] = line.split(':').map((part) => part.trim());
    const upTo = cap === '*' ? undefined : Number(cap);
    const ratePercent = Number(rate);
    if (extra.length || !cap || !rate || (upTo !== undefined && (!Number.isFinite(upTo) || upTo <= 0)) || !Number.isFinite(ratePercent)) {
      throw new Error(`Enter tax slab ${index + 1} as tariff-cap: rate, using * for the final slab.`);
    }
    return { ...(upTo !== undefined ? { upTo } : {}), ratePercent };
  });
}

export default function AdminSettingsPage() {
  const [values, setValues] = useState({});
  const [commission, setCommission] = useState('');
  const [taxSlabs, setTaxSlabs] = useState('');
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
      setValues({ ...settings, childPolicyText: settings.childPolicyText || '', extraBedPolicyText: settings.extraBedPolicyText || '' });
      const defaultCommission = settings.commissionDefaultPercent;
      setCommission(defaultCommission ?? '');
      setTaxSlabs(formatTaxSlabs(settings.taxSlabs || []));
      setError('');
    }).catch((err) => { if (active) setError(extractError(err, 'Could not load platform settings.')); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision]);

  async function saveSettings(event) {
    event.preventDefault();
    if (!window.confirm('Apply the updated platform settings?')) return;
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
      if (values.taxSlabs?.length && taxSlabs.trim()) patch.taxSlabs = parseTaxSlabs(taxSlabs);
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

  if (loading) return <div className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5"><PageLoader message="Loading platform settings…" /></div>;
  if (error) return <div className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5"><ErrorState message={error} onRetry={() => setRevision((value) => value + 1)} /></div>;

  const fields = settingFields.filter(([key, , type]) => type === 'textarea' || values[key] !== undefined);
  const contactFields = ['phone', 'email', 'address'].filter((key) => values.contact?.[key] !== undefined);
  return <section className="flex flex-col gap-4.5 min-w-0 [&_.error-state]:my-4 [&_.error-state]:mx-0 [&_.error-state]:p-5 [&_.error-state]:rounded-lg [&_.error-state]:bg-admin-white [&_.huw-card]:border-0 [&_.huw-card]:shadow-none max-[640px]:gap-3.5">
    <div className="[&>div:first-child]:min-w-0 [&_[data-tw-admin-eyebrow]+h1]:mt-0 flex items-end justify-between gap-4 flex-wrap [&_h1]:m-0 [&_h1]:text-admin-ink [&_h1]:text-2xl [&_h1]:font-[650] [&_h1]:tracking-[-.35px] [&_h1]:leading-[1.25] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:max-w-[70ch] [&_p]:text-admin-muted [&_p]:text-[13px] max-[640px]:items-start max-[640px]:flex-col max-[640px]:gap-2.5"><div><span className="inline-flex items-center mb-[5px] text-admin-accent text-[10.5px] leading-[1.2] font-bold tracking-[.09em] uppercase" data-tw-admin-eyebrow="" >CONFIGURATION</span><h1>Platform settings</h1><p>Manage operating defaults and marketplace configuration.</p></div></div>
    <div className="grid grid-cols-[minmax(0,_.85fr)_minmax(0,_1.15fr)] gap-4 items-start max-[1200px]:grid-cols-1">
      <form className="min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] p-5 max-[640px]:p-3.5" onSubmit={saveCommission}><div className="flex items-center justify-between gap-3 mb-4 [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-[15px] [&_h2]:font-[650]"><div className="flex items-center gap-3 text-admin-accent [&>div]:flex [&>div]:flex-col [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-[15px] [&_h2]:font-[650] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:text-admin-muted [&_p]:text-[12.5px]"><SettingsIcon size={19} /><div><h2>Marketplace commission</h2><p>Default commission applied to new vendor accounts.</p></div></div></div><label className="flex flex-col gap-1.5 text-admin-text text-[13px] font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal [&_small]:leading-normal">Default commission (%)<input type="number" min="0" max="100" step="0.1" required value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="e.g. 12" /><small>Use a value between 0 and 100. Existing custom vendor rates are not overwritten.</small></label><div className="flex justify-end gap-2 mt-4.5" data-tw-admin-modal-actions="" ><button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" disabled={saving} data-tw-admin-button="" ><Save size={16} />{saving ? 'Saving…' : 'Save commission'}</button></div></form>
      <form className="min-w-0 border border-admin-border rounded-lg bg-admin-white shadow-[0_1px_2px_rgb(16_24_40_/_5%)] p-5 max-[640px]:p-3.5" onSubmit={saveSettings}><div className="flex items-center justify-between gap-3 mb-4 [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-[15px] [&_h2]:font-[650]"><div><div className="flex items-center gap-3 text-admin-accent [&>div]:flex [&>div]:flex-col [&_h2]:m-0 [&_h2]:text-admin-ink [&_h2]:text-[15px] [&_h2]:font-[650] [&_p]:mt-0.5 [&_p]:mx-0 [&_p]:mb-0 [&_p]:text-admin-muted [&_p]:text-[12.5px]"><SettingsIcon size={19} /><div><h2>General settings</h2><p>Configuration values provided by the backend.</p></div></div></div></div>
        <div className="grid grid-cols-[1fr_1fr] gap-3 mb-3 max-[640px]:grid-cols-1">
          {fields.map(([key, label, type]) => (
            <label className="flex flex-col gap-1.5 text-admin-text text-[13px] font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal [&_small]:leading-normal" key={key}>
              {label}
              {type === 'textarea' ? (
                <textarea
                  rows={4}
                  maxLength={2000}
                  value={values[key] || ''}
                  onChange={(e) => setValues({ ...values, [key]: e.target.value })}
                />
              ) : type === 'boolean' ? (
                <select value={String(values[key])} onChange={(e) => setValues({ ...values, [key]: e.target.value === 'true' })}>
                  <option value="true">Enabled</option>
                  <option value="false">Disabled</option>
                </select>
              ) : (
                <input
                  type={type === 'number' ? 'number' : 'text'}
                  min={settingBounds[key]?.[0]}
                  max={settingBounds[key]?.[1]}
                  step={key === 'vendorCancellationFlagThreshold' ? 1 : undefined}
                  value={values[key]}
                  onChange={(e) => setValues({ ...values, [key]: type === 'number' ? Number(e.target.value) : e.target.value })}
                />
              )}
            </label>
          ))}
          {contactFields.map((key) => <label className="flex flex-col gap-1.5 text-admin-text text-[13px] font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal [&_small]:leading-normal" key={`contact-${key}`}>Contact {key}<input type={key === 'email' ? 'email' : 'text'} value={values.contact[key]} onChange={(e) => setValues({ ...values, contact: { ...values.contact, [key]: e.target.value } })} /></label>)}
        </div>
        <label className="flex flex-col gap-1.5 text-admin-text text-[13px] font-medium [&_input]:w-full [&_input]:min-h-[38px] [&_input]:py-2 [&_input]:px-[11px] [&_input]:border [&_input]:border-admin-border [&_input]:rounded-md [&_input]:outline-none [&_input]:text-admin-ink [&_input]:bg-admin-white [&_input]:text-[13px] [&_select]:w-full [&_select]:min-h-[38px] [&_select]:py-2 [&_select]:px-[11px] [&_select]:border [&_select]:border-admin-border [&_select]:rounded-md [&_select]:outline-none [&_select]:text-admin-ink [&_select]:bg-admin-white [&_select]:text-[13px] [&_input:focus]:border-admin-ink [&_input:focus]:shadow-[0_0_0_3px_#142a431f] [&_select:focus]:border-admin-ink [&_select:focus]:shadow-[0_0_0_3px_#142a431f] [&_small]:text-admin-muted [&_small]:text-xs [&_small]:font-normal [&_small]:leading-normal">Tax slabs (tariff-cap: rate; one per line, use * for the final slab)<textarea className="w-full mt-1.5 py-[9px] px-[11px] border border-admin-border rounded-md text-admin-ink font-mono text-xs" rows={6} value={taxSlabs} onChange={(e) => setTaxSlabs(e.target.value)} placeholder={'7500: 5\n*: 18'} /></label>
        <div className="flex justify-end gap-2 mt-4.5" data-tw-admin-modal-actions="" ><button className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] primary" disabled={saving} data-tw-admin-button="" ><Save size={16} />{saving ? 'Saving…' : 'Save settings'}</button></div>
      </form>
    </div>
  </section>;
}
