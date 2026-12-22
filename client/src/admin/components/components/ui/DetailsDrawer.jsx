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
  if (value === null || value === undefined || value === '') return <span className="text-admin-muted">—</span>;
  const leaf = path.split('.').pop();
  if (STATUS.test(leaf) && typeof value === 'string') return <StatusPill value={value} />;
  if (typeof value === 'number' && MONEY.test(leaf)) return inr(value);
  if (typeof value === 'string' && DATE.test(leaf) && !Number.isNaN(Date.parse(value)) && value.length >= 10) return formatDateTime(value);
  if (Array.isArray(value)) return value.length ? `${value.length} item${value.length === 1 ? '' : 's'}` : <span className="text-admin-muted">None</span>;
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
    <div className="fixed inset-0 z-[190] flex justify-end bg-[rgb(16_24_40_/_36%)]" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <aside className="[&_:focus-visible]:outline-2 [&_:focus-visible]:outline-admin-ink [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:rounded w-[min(460px,_100%)] h-full flex flex-col bg-admin-white shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)] animate-admin-drawer-in motion-reduce:animate-none motion-reduce:transition-none" role="dialog" aria-modal="true" aria-label={`${title} details`}>
        <header className="flex items-start justify-between gap-3 py-4.5 px-5 border-b border-admin-border [&_small]:text-admin-muted [&_small]:text-xs [&_h2]:mt-0.5 [&_h2]:mx-0 [&_h2]:mb-0 [&_h2]:break-words [&_h2]:text-admin-ink [&_h2]:text-base [&_h2]:font-[650]">
          <div><small>{title}</small><h2>{displayValue(record.bookingNumber || record.businessName || record.hotelName || record.name || record.code || record.title || record.payoutNumber || record._id || record.id)}</h2></div>
          <button type="button" className="w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed" onClick={onClose} aria-label="Close details" data-tw-admin-icon-button="" ><X size={18} /></button>
        </header>
        <dl className="flex-1 overflow-y-auto m-0 pt-1.5 px-5 pb-6">
          {rows.map(([path, value]) => (
            <div key={path} className="grid grid-cols-[140px_minmax(0,_1fr)] gap-3 py-2.5 px-0 border-b border-admin-border-muted [&_dt]:text-admin-muted [&_dt]:text-[12.5px] [&_dd]:m-0 [&_dd]:break-words [&_dd]:text-admin-ink max-[640px]:grid-cols-1 max-[640px]:gap-0.5"><dt>{labelize(path.replace(/\./g, ' '))}</dt><dd>{renderValue(path, value)}</dd></div>
          ))}
        </dl>
      </aside>
    </div>
  );
}
