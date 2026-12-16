import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

// Bottom sheet from the prototype (.shade / .sheet).
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="shade" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="sheetTitle">
        <div className="od-row sheet-top">
          <h2 id="sheetTitle">{title}</h2>
          <button ref={closeRef} type="button" className="round od-fixed" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </div>
        <div className="od-stack sheet-body">{children}</div>
      </section>
    </div>
  );
}
