import { useEffect, useRef } from 'react';
import { AlertTriangle, Info } from 'lucide-react';

/**
 * In-app replacement for window.confirm. Rendered by AdminResourcePage so every
 * "confirm: true" action keeps its exact handler but gets a proper modal.
 */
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
    <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel?.(); }}>
      <section className="admin-modal admin-modal-sm" role="alertdialog" aria-modal="true" aria-labelledby="admin-confirm-title" aria-describedby="admin-confirm-message">
        <div className="admin-confirm-body">
          <span className={`admin-confirm-icon ${danger ? 'danger' : 'info'}`}>{danger ? <AlertTriangle size={20} /> : <Info size={20} />}</span>
          <div>
            <h2 id="admin-confirm-title">{title}</h2>
            <p id="admin-confirm-message">{message}</p>
          </div>
        </div>
        <div className="admin-modal-actions">
          <button type="button" className="admin-button secondary" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" ref={confirmRef} className={`admin-button ${danger ? 'danger-solid' : 'primary'}`} onClick={onConfirm} disabled={busy}>{confirmLabel}</button>
        </div>
      </section>
    </div>
  );
}
