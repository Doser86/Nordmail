import { forwardRef, useMemo, useState } from 'react';
import type { Person } from '../types';
import { colorFor, initials } from '../util';
import { Users } from 'lucide-react';
import { tl, plural } from '../i18n';

interface Props {
  value: string;
  onChange: (v: string) => void;
  people: Person[];
  placeholder?: string;
}

/** Mottakerfelt med forslag fra kontakter og tidligere korrespondanse. */
export const RecipientInput = forwardRef<HTMLInputElement, Props>(function RecipientInput({ value, onChange, people, placeholder }, ref) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const parts = value.split(/,\s*/);
  const current = parts[parts.length - 1].trim().toLowerCase();
  const already = new Set(parts.slice(0, -1).map((p) => p.trim().toLowerCase()));

  const suggestions = useMemo(() => {
    if (current.length < 1) return [];
    return people
      .filter((p) => p.members || !already.has(p.email.toLowerCase()))
      .filter((p) => p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(current)) || (!p.members && p.email.toLowerCase().startsWith(current)) || p.name.toLowerCase().startsWith(current))
      .slice(0, 6);
  }, [current, people, value]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (p: Person) => {
    const add = p.members?.length ? p.members.filter((e) => !already.has(e.toLowerCase())) : [p.email];
    const next = [...parts.slice(0, -1).map((x) => x.trim()).filter(Boolean), ...add].join(', ') + ', ';
    onChange(next);
    setOpen(false);
    setActive(0);
  };

  return (
    <div className="rcpt">
      <input
        ref={ref}
        value={value}
        placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (!open || suggestions.length === 0) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (a + 1) % suggestions.length); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (a - 1 + suggestions.length) % suggestions.length); }
          else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); pick(suggestions[active]); }
          else if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); }
        }}
      />
      {open && suggestions.length > 0 && (
        <div className="rcpt-list">
          {suggestions.map((p, i) => (
            <button key={p.email} className={i === active ? 'active' : ''} onMouseDown={(e) => { e.preventDefault(); pick(p); }} onMouseEnter={() => setActive(i)}>
              <span className="av" style={{ background: p.members ? 'var(--accent-strong)' : colorFor(p.email) }}>{p.members ? <Users size={15} /> : initials(p.name)}</span>
              <span><b>{p.name}</b><small>{p.members ? tl('Gruppe') + ' · ' + plural(p.members.length, '1 person', '{0} personer') : p.email}</small></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
});
