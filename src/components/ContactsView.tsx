import { tl, locale } from '../i18n';
import { useState } from 'react';
import { Mail, Users } from 'lucide-react';
import type { Account, Contact } from '../types';
import { colorFor, initials } from '../util';

interface Props {
  contacts: Contact[];
  accounts: Account[];
  search: string;
  onMail: (email: string) => void;
  onContext: (c: Contact, e: React.MouseEvent) => void;
}

export function ContactsView({ contacts, accounts, search, onMail, onContext }: Props) {
  const q = search.trim().toLowerCase();
  const list = contacts
    .filter((c) => !q || [c.name, c.email, c.company ?? ''].some((s) => s.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, locale()));
  const [sel, setSel] = useState<string | null>(list[0]?.id ?? null);
  const c = contacts.find((x) => x.id === sel) ?? null;

  return (
    <>
      <section className="pane contacts-list">
        <div className="list-head"><h2>{tl("Kontakter")}</h2><span style={{ color: 'var(--text-3)' }}>{list.length}</span></div>
        <div className="list-body">
          {list.map((x) => (
            <div key={x.id} className={`c-row ${sel === x.id ? 'selected' : ''}`} onClick={() => setSel(x.id)}
              onContextMenu={(e) => { e.preventDefault(); setSel(x.id); onContext(x, e); }}>
              <div className="av" style={{ background: colorFor(x.email) }}>{initials(x.name)}</div>
              <div>{x.name}<small>{x.company ?? x.email}</small></div>
            </div>
          ))}
        </div>
      </section>
      <section className="pane reader">
        {!c ? (
          <div className="empty"><div><Users size={48} strokeWidth={1.2} /><div>{tl("Velg en kontakt")}</div></div></div>
        ) : (
          <div className="c-card">
            <div className="big" style={{ background: colorFor(c.email) }}>{initials(c.name)}</div>
            <h1>{c.name}</h1>
            <div className="sub">{[c.title, c.company].filter(Boolean).join(' · ')}</div>
            <div style={{ marginTop: 16 }}>
              <button className="tb-btn tb-primary" onClick={() => onMail(c.email)}><Mail size={16} /> {tl("Send e-post")}</button>
            </div>
            <dl className="c-props">
              <dt>{tl("E-post")}</dt><dd><a href={`mailto:${c.email}`} onClick={(e) => { e.preventDefault(); onMail(c.email); }}>{c.email}</a></dd>
              {c.phone && (<><dt>{tl("Telefon")}</dt><dd>{c.phone}</dd></>)}
              {c.company && (<><dt>{tl("Firma")}</dt><dd>{c.company}</dd></>)}
              <dt>{tl("Konto")}</dt><dd>{accounts.find((a) => a.id === c.accountId)?.email}</dd>
            </dl>
          </div>
        )}
      </section>
    </>
  );
}
