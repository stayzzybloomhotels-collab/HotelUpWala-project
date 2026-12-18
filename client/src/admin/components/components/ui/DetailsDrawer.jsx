import { useEffect } from 'react';
import { X } from 'lucide-react';
import { formatDateTime, inr } from '../../../../utils/format.js';
import { displayValue, labelize } from '../../utils/adminUtils.js';
import StatusPill from './StatusPill.jsx';

const HIDDEN = new Set(['__v', 'password', 'passwordHash', 'tokenVersion', 'refreshTokens']);
const MONEY = /(amount|price|revenue|commission|balance|delta|fee)$/i;
const DATE = /(at|date|till|from|checkin|checkout|on)$/i;
const STATUS = /status$/i;

function flatten(source, prefix = '', depth = 0, out = []) {
  Object.entries(source || {}).forEach(([key, value]) => {
    if (HIDDEN.has(key)) return;
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value) && depth < 2) flatten(value, path, depth + 1, out);
    else out.push([path, value]);
  });
  return out;
}

function renderValue(path, value) {
  if (value === null || value === undefined || value === '') return <span className="admin-muted">—</span>;
  const leaf = path.split('.').pop();
  if (STATUS.test(leaf) && typeof value === 'string') return <StatusPill value={value} />;
  if (typeof value === 'number' && MONEY.test(leaf)) return inr(value);
  if (typeof value === 'string' && DATE.test(leaf) && !Number.isNaN(Date.parse(value)) && value.length >= 10) return formatDateTime(value);
  if (Array.isArray(value)) return value.length ? `${value.length} item${value.length === 1 ? '' : 's'}` : <span className="admin-muted">None</span>;
  return displayValue(value);
}

/** Read-only slide-over built from the row the table already loaded. No extra API calls. */
export default function DetailsDrawer({ record, title, onClose }) {
  useEffect(() => {
    if (!record) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [record, onClose]);

  if (!record) return null;
  const rows = flatten(record);
  return (
    <div className="admin-drawer-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="admin-drawer" role="dialog" aria-modal="true" aria-label={`${title} details`}>
        <header className="admin-drawer-header">
          <div><small>{title}</small><h2>{displayValue(record.bookingNumber || record.businessName || record.hotelName || record.name || record.code || record.title || record.payoutNumber || record._id || record.id)}</h2></div>
          <button type="button" className="admin-icon-button" onClick={onClose} aria-label="Close details"><X size={18} /></button>
        </header>
        <dl className="admin-drawer-body">
          {rows.map(([path, value]) => (
            <div key={path} className="admin-drawer-row"><dt>{labelize(path.replace(/\./g, ' '))}</dt><dd>{renderValue(path, value)}</dd></div>
          ))}
        </dl>
      </aside>
    </div>
  );
}
