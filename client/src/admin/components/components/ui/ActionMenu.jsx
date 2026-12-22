import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

/**
 * Three-dot row menu. Items: { label, tone?, disabled?, onSelect }.
 * Rendered in a portal so table overflow never clips it.
 */
export default function ActionMenu({ items, busy = false, label = 'Row actions' }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0, up: false });
  const buttonRef = useRef(null);
  const menuRef = useRef(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const height = menuRef.current?.offsetHeight || 0;
    const up = rect.bottom + height + 12 > window.innerHeight && rect.top > height + 12;
    setPosition({ top: up ? rect.top - 6 : rect.bottom + 6, left: Math.max(12, rect.right - 208), up });
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return undefined;
    const close = () => setOpen(false);
    const onKey = (event) => { if (event.key === 'Escape') { setOpen(false); buttonRef.current?.focus(); } };
    const onDown = (event) => {
      if (menuRef.current?.contains(event.target) || buttonRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  return (
    <>
      <button ref={buttonRef} type="button" className={`w-[34px] h-[34px] inline-grid place-items-center shrink-0 border border-transparent rounded-md text-admin-muted bg-transparent cursor-pointer transition-colors duration-150 enabled:hover:text-admin-ink enabled:hover:bg-admin-surface [&.active]:text-admin-ink [&.active]:bg-admin-surface disabled:opacity-50 disabled:cursor-not-allowed w-8 h-8${open ? ' active' : ''}`} aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={() => setOpen((value) => !value)} data-tw-admin-icon-button="" >
        <MoreHorizontal size={18} />
      </button>
      {open && createPortal(
        <div ref={menuRef} role="menu" className="box-border [&_*]:box-border [&_button]:font-inherit [&_:focus-visible]:outline-2 [&_:focus-visible]:outline-admin-ink [&_:focus-visible]:outline-offset-2 [&_:focus-visible]:rounded fixed z-[300] w-[208px] p-[5px] border border-admin-border rounded-[10px] bg-admin-white shadow-[0_12px_32px_rgb(16_24_40_/_16%),_0_2px_6px_rgb(16_24_40_/_8%)]" style={{ top: position.top, left: position.left, transform: position.up ? 'translateY(-100%)' : undefined }}>
          {items.map((item, index) => (
            <div key={item.label}>
              {item.divider && index > 0 && <div className="h-px my-[5px] mx-1.5 bg-admin-border-muted" role="separator" />}
              <button type="button" role="menuitem" className={`w-full flex items-center gap-2 min-h-8 py-0 px-2.5 border-0 rounded-md text-admin-text bg-transparent text-[13px] text-left cursor-pointer enabled:hover:bg-admin-surface enabled:hover:text-admin-ink disabled:text-admin-subtle disabled:cursor-not-allowed [&.danger]:text-admin-danger [&.danger:hover:not(:disabled)]:bg-admin-danger-bg [&.success]:text-admin-success ${item.tone || ''}`} disabled={item.disabled} onClick={() => { setOpen(false); item.onSelect(); }}>
                {item.label}
              </button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </>
  );
}
