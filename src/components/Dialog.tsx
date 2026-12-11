import { tl } from '../i18n';
import { useEffect, useRef, useState } from 'react';

export interface DialogState {
  title: string;
  message?: string;
  /** Vis tekstfelt med denne startverdien */
  input?: string;
  placeholder?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Ekstra knapp mellom avbryt og bekreft */
  altLabel?: string;
  danger?: boolean;
  /** Tillat tomt tekstfelt */
  allowEmpty?: boolean;
  /** Vis tekstfeltet som passordfelt */
  password?: boolean;
  onConfirm: (value: string) => void;
  onAlt?: () => void;
}

/** Egen dialog i stedet for nettleserens confirm/prompt (som ikke fungerer i skrivebordsappen). */
export function Dialog({ d, onClose }: { d: DialogState; onClose: () => void }) {
  const [value, setValue] = useState(d.input ?? '');
  const inputRef = useRef<HTMLInputElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (d.input !== undefined) { inputRef.current?.focus(); inputRef.current?.select(); }
    else okRef.current?.focus();
  }, [d.input]);

  const ok = () => {
    if (d.input !== undefined && !d.allowEmpty && !value.trim()) return;
    d.onConfirm(value.trim());
    onClose();
  };

  return (
    <div className="compose-backdrop dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } if (e.key === 'Enter') { e.preventDefault(); ok(); } }}>
      <div className="dialog" role="dialog" aria-modal="true">
        <h3>{d.title}</h3>
        {d.message && <p>{d.message}</p>}
        {d.input !== undefined && (
          <input ref={inputRef} className="s-input" type={d.password ? 'password' : 'text'} value={value} placeholder={d.placeholder} onChange={(e) => setValue(e.target.value)} />
        )}
        <div className="dialog-actions">
          <button className="s-btn" onClick={onClose}>{d.cancelLabel ?? tl("Avbryt")}</button>
          {d.altLabel && <button className="s-btn" onClick={() => { d.onAlt?.(); onClose(); }}>{d.altLabel}</button>}
          <button ref={okRef} className={`s-btn primary ${d.danger ? 'danger-fill' : ''}`} onClick={ok}>{d.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
