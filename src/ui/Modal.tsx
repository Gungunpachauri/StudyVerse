import { useEffect, useRef, type ReactNode } from 'react';

/** A dialog. `notebook` draws it as the leather study notebook (journal, bag, wardrobe). */
export function Modal({ title, onClose, children, wide, notebook }: { title: string; onClose?: () => void; children: ReactNode; wide?: boolean; notebook?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const first = ref.current?.querySelector<HTMLElement>('input, button, select');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`card${wide ? ' wide' : ''}${notebook ? ' notebook' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="card-head">
          <h2>{title}</h2>
          {onClose && (
            <button className="icon" onClick={onClose} aria-label="Close">
              ×
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
