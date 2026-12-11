import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type MenuItem =
  | 'sep'
  | {
      label: string;
      icon?: LucideIcon;
      color?: string; // fargeprikk, f.eks. for kategorier
      shortcut?: string;
      checked?: boolean;
      danger?: boolean;
      disabled?: boolean;
      hint?: string; // vises dempet til høyre, f.eks. «fase 4»
      onClick?: () => void;
      submenu?: MenuItem[];
    };

export interface MenuState {
  x: number;
  y: number;
  items: MenuItem[];
}

interface Props extends MenuState {
  onClose: () => void;
  nested?: boolean;
}

/** Høyreklikkmeny med undermenyer. Plasserer seg selv innenfor vinduet. */
export function ContextMenu({ x, y, items, onClose, nested }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [sub, setSub] = useState<{ index: number; x: number; y: number } | null>(null);
  const [active, setActive] = useState(-1);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const left = x + r.width > window.innerWidth - 8 ? Math.max(8, (nested ? x - r.width - 200 : x - r.width)) : x;
    const top = y + r.height > window.innerHeight - 8 ? Math.max(8, window.innerHeight - r.height - 8) : y;
    setPos({ left, top });
  }, [x, y, nested]);

  useEffect(() => {
    if (nested) return;
    const down = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.ctx')) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    };
    const blur = () => onClose();
    window.addEventListener('mousedown', down, true);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', blur);
    return () => {
      window.removeEventListener('mousedown', down, true);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', blur);
    };
  }, [onClose, nested]);

  // Piltaster opp/ned og Enter i hovedmenyen
  useEffect(() => {
    if (nested) return;
    const key = (e: KeyboardEvent) => {
      const idx = items.map((it, i) => (it !== 'sep' && !it.disabled ? i : -1)).filter((i) => i >= 0);
      if (!idx.length) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        const cur = idx.indexOf(active);
        const next = e.key === 'ArrowDown' ? idx[(cur + 1) % idx.length] : idx[(cur - 1 + idx.length) % idx.length];
        setActive(next);
      } else if (e.key === 'Enter' && active >= 0) {
        e.preventDefault(); e.stopPropagation();
        const it = items[active];
        if (it !== 'sep' && it.onClick) { it.onClick(); onClose(); }
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [items, active, onClose, nested]);

  return (
    <div className="ctx" ref={ref} style={{ left: pos.left, top: pos.top }} onContextMenu={(e) => e.preventDefault()} role="menu">
      {items.map((it, i) => {
        if (it === 'sep') return <div key={`s${i}`} className="ctx-sep" />;
        const Icon = it.icon;
        return (
          <button
            key={`${it.label}${i}`}
            role="menuitem"
            className={`ctx-item ${it.danger ? 'danger' : ''} ${active === i ? 'active' : ''}`}
            disabled={it.disabled}
            onMouseEnter={(e) => {
              setActive(i);
              if (it.submenu) {
                const r = e.currentTarget.getBoundingClientRect();
                setSub({ index: i, x: r.right - 4, y: r.top - 5 });
              } else setSub(null);
            }}
            onClick={() => {
              if (it.submenu) return;
              it.onClick?.();
              onClose();
            }}
          >
            <span className="ctx-ico">
              {it.checked ? <Check size={15} /> : it.color ? <span className="ctx-dot" style={{ background: it.color }} /> : Icon ? <Icon size={15} /> : null}
            </span>
            <span className="ctx-label">{it.label}</span>
            {it.hint && <span className="ctx-hint">{it.hint}</span>}
            {it.shortcut && <span className="ctx-key">{it.shortcut}</span>}
            {it.submenu && <ChevronRight size={14} className="ctx-arrow" />}
          </button>
        );
      })}
      {sub && (() => {
        const it = items[sub.index];
        // Undermenyen tegnes direkte i body, så den ikke klippes av hovedmenyen
        return it !== 'sep' && it.submenu ? createPortal(<ContextMenu nested x={sub.x} y={sub.y} items={it.submenu} onClose={onClose} />, document.body) : null;
      })()}
    </div>
  );
}
