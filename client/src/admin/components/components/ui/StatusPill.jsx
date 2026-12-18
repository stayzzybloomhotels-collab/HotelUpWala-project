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
  if (value === null || value === undefined || value === '') return <span className="admin-muted">—</span>;
  const key = String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return <span className={`admin-status tone-${statusTone(value)} status-${key}`}><i />{displayValue(value).replace(/_/g, ' ')}</span>;
}
