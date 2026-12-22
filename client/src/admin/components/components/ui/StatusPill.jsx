import { displayValue } from '../../utils/adminUtils.js';

const GOOD = ['approved', 'verified', 'active', 'paid', 'processed', 'completed', 'confirmed', 'resolved', 'captured', 'connected', 'visible', 'published', 'yes', 'true'];
const WARN = ['pending', 'requested', 'processing', 'payment_pending', 'authorized', 'under_review', 'submitted', 'in_progress', 'created', 'refund_pending', 'open', 'partially_refunded'];
const BAD = ['rejected', 'failed', 'blocked', 'suspended', 'cancelled', 'expired', 'disabled', 'hidden', 'no_show'];

function statusTone(value) {
  const key = String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  if (GOOD.includes(key)) return 'good';
  if (WARN.includes(key)) return 'warn';
  if (BAD.includes(key)) return 'bad';
  if (key === 'refunded') return 'info';
  return 'neutral';
}

export default function StatusPill({ value }) {
  if (value === null || value === undefined || value === '') return <span className="text-admin-muted">—</span>;
  const key = String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return <span className={`inline-flex items-center gap-1.5 py-0.5 pr-[9px] pl-2 rounded-full text-admin-text-gray bg-admin-border-muted text-xs font-medium capitalize whitespace-nowrap [&>i]:w-1.5 [&>i]:h-1.5 [&>i]:flex-[0_0_6px] [&>i]:rounded-full [&>i]:bg-current [&.tone-good]:text-admin-success [&.tone-good]:bg-admin-success-bg [&.tone-warn]:text-admin-warning [&.tone-warn]:bg-admin-warning-bg [&.tone-bad]:text-admin-danger [&.tone-bad]:bg-admin-danger-bg [&.tone-info]:text-admin-purple [&.tone-info]:bg-admin-purple-bg tone-${statusTone(value)} status-${key}`} data-tw-admin-status="" ><i />{displayValue(value).replace(/_/g, ' ')}</span>;
}
