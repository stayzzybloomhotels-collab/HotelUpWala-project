import { useEffect, useRef } from 'react';
import { AlertTriangle, Info } from 'lucide-react';


export default function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', tone = 'default', busy = false, onConfirm, onCancel }) {
  const confirmRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    confirmRef.current?.focus();
    const onKey = (event) => { if (event.key === 'Escape') onCancel?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;
  const danger = tone === 'danger';
  return (
    <div className="fixed inset-0 z-[200] grid place-items-center p-5 bg-[rgb(16_24_40_/_48%)]" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel?.(); }}>
      <section className="w-[min(520px,_100%)] max-h-[90vh] overflow-y-auto p-5.5 rounded-xl bg-admin-white shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)] max-[640px]:p-4.5 w-[min(420px,_100%)]" role="alertdialog" aria-modal="true" aria-labelledby="admin-confirm-title" aria-describedby="admin-confirm-message">
        <div className="flex gap-3.5 [&_h2]:mt-0 [&_h2]:mx-0 [&_h2]:mb-1.5 [&_h2]:text-admin-ink [&_h2]:text-base [&_h2]:font-[650] [&_p]:m-0 [&_p]:text-admin-muted">
          <span className={`w-[38px] h-[38px] flex-[0_0_38px] grid place-items-center rounded-full [&.danger]:text-admin-danger [&.danger]:bg-admin-danger-bg [&.info]:text-admin-ink [&.info]:bg-admin-neutral-bg ${danger ? 'danger' : 'info'}`}>{danger ? <AlertTriangle size={20} /> : <Info size={20} />}</span>
          <div>
            <h2 id="admin-confirm-title">{title}</h2>
            <p id="admin-confirm-message">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 mt-4.5" data-tw-admin-modal-actions="" >
          <button type="button" className="min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] secondary" onClick={onCancel} disabled={busy} data-tw-admin-button="" >Cancel</button>
          <button type="button" ref={confirmRef} className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 py-0 px-[13px] border border-transparent rounded-md text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors duration-150 disabled:opacity-55 disabled:cursor-not-allowed [&.primary]:text-admin-white [&.primary]:bg-admin-ink [&.primary:hover:not(:disabled)]:bg-admin-ink-hover [&.secondary]:text-admin-text [&.secondary]:border-admin-border [&.secondary]:bg-admin-white [&.secondary:hover:not(:disabled)]:border-admin-border-strong [&.secondary:hover:not(:disabled)]:bg-admin-surface [&.danger]:text-admin-danger [&.danger]:border-admin-danger-border [&.danger]:bg-admin-danger-bg [&.danger-solid]:text-admin-white [&.danger-solid]:bg-admin-danger [&.danger-solid:hover:not(:disabled)]:bg-admin-danger-hover [&.success]:text-admin-success [&.success]:border-admin-success-border [&.success]:bg-admin-success-bg [&.wide]:w-full [&.wide]:min-h-[42px] ${danger ? 'danger-solid' : 'primary'}`} onClick={onConfirm} disabled={busy} data-tw-admin-button="" >{confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}
