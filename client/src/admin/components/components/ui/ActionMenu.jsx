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
      <button ref={buttonRef} type="button" className={`admin-icon-button admin-kebab${open ? ' active' : ''}`} aria-label={label} aria-haspopup="menu" aria-expanded={open} disabled={busy} onClick={() => setOpen((value) => !value)}>
        <MoreHorizontal size={18} />
      </button>
      {open && createPortal(
        <div ref={menuRef} role="menu" className="admin-menu" style={{ top: position.top, left: position.left, transform: position.up ? 'translateY(-100%)' : undefined }}>
          {items.map((item, index) => (
            <div key={item.label}>
              {item.divider && index > 0 && <div className="admin-menu-divider" role="separator" />}
              <button type="button" role="menuitem" className={`admin-menu-item ${item.tone || ''}`} disabled={item.disabled} onClick={() => { setOpen(false); item.onSelect(); }}>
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
