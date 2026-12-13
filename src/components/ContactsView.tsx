import { tl, locale, plural } from '../i18n';
import { useEffect, useMemo, useState } from 'react';
import { Mail, Users, UserPlus, Pencil, Trash2, Plus, X, UsersRound } from 'lucide-react';
import type { Account, Contact, ContactGroup, Person } from '../types';
import { colorFor, initials } from '../util';

interface Props {
  contacts: Contact[];
  groups: ContactGroup[];
  accounts: Account[];
  people: Person[];
  search: string;
  onMail: (to: string) => void;
  onContext: (c: Contact, e: React.MouseEvent) => void;
  onSaveContact: (id: string | null, accountId: string | null, c: Partial<Contact>) => Promise<boolean>;
  onDeleteContact: (c: Contact) => void;
  onSaveGroup: (g: Partial<ContactGroup>) => Promise<string | null>;
  onDeleteGroup: (g: ContactGroup) => void;
}

type Sel = { kind: 'contact'; id: string } | { kind: 'group'; id: string } | { kind: 'new-contact' } | { kind: 'new-group' } | null;

const where = (c: Contact, accounts: Account[]) => {
  const a = accounts.find((x) => x.id === c.accountId);
  if (c.provider === 'graph') return tl('Microsoft · {0}', a?.email ?? '');
  if (c.provider === 'carddav') return tl('Server · {0}', a?.email ?? '');
  return tl('Bare i ViddeMail');
};

export function ContactsView(p: Props) {
  const { contacts, groups, accounts, search } = p;
  const q = search.trim().toLowerCase();
  const list = useMemo(() => contacts
    .filter((c) => !q || [c.name, c.email, c.company ?? ''].some((s) => (s ?? '').toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name, locale())), [contacts, q]);
  const glist = useMemo(() => groups.filter((g) => !q || g.name.toLowerCase().includes(q) || g.members.some((m) => m.email.toLowerCase().includes(q))), [groups, q]);

  const [sel, setSel] = useState<Sel>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => { if (!sel && list[0]) setSel({ kind: 'contact', id: list[0].id }); }, [list, sel]);

  const contact = sel?.kind === 'contact' ? contacts.find((x) => x.id === sel.id) ?? null : null;
  const group = sel?.kind === 'group' ? groups.find((x) => x.id === sel.id) ?? null : null;
  const pick = (s: Sel) => { setSel(s); setEditing(false); };

  return (
    <>
      <section className="pane contacts-list">
        <div className="list-head">
          <h2>{tl("Kontakter")}</h2>
          <div className="ct-actions">
            <button className="icon-btn" title={tl("Ny kontakt")} onClick={() => pick({ kind: 'new-contact' })}><UserPlus size={17} /></button>
            <button className="icon-btn" title={tl("Ny gruppe")} onClick={() => pick({ kind: 'new-group' })}><UsersRound size={17} /></button>
          </div>
        </div>
        <div className="list-body">
          <div className="ct-section">{tl("Grupper")} <span>{glist.length}</span></div>
          {glist.length === 0 && <button className="ct-empty" onClick={() => pick({ kind: 'new-group' })}><Plus size={14} /> {tl("Lag en gruppe")}</button>}
          {glist.map((g) => (
            <div key={g.id} className={`c-row ${sel?.kind === 'group' && sel.id === g.id ? 'selected' : ''}`} onClick={() => pick({ kind: 'group', id: g.id })}>
              <div className="av" style={{ background: g.color || 'var(--accent-strong)' }}><Users size={17} /></div>
              <div>{g.name}<small>{plural(g.members.length, '1 person', '{0} personer')}</small></div>
            </div>
          ))}
          <div className="ct-section">{tl("Personer")} <span>{list.length}</span></div>
          {list.length === 0 && <button className="ct-empty" onClick={() => pick({ kind: 'new-contact' })}><Plus size={14} /> {tl("Legg til en kontakt")}</button>}
          {list.map((x) => (
            <div key={x.id} className={`c-row ${sel?.kind === 'contact' && sel.id === x.id ? 'selected' : ''}`} onClick={() => pick({ kind: 'contact', id: x.id })}
              onContextMenu={(e) => { e.preventDefault(); pick({ kind: 'contact', id: x.id }); p.onContext(x, e); }}>
              <div className="av" style={{ background: colorFor(x.email || x.name) }}>{initials(x.name)}</div>
              <div>{x.name}<small>{x.company || x.email}</small></div>
            </div>
          ))}
        </div>
      </section>
      <section className="pane reader">
        {sel?.kind === 'new-contact' || (contact && editing) ? (
          <ContactForm key={contact?.id ?? 'new'} contact={contact} accounts={accounts}
            onCancel={() => contact ? setEditing(false) : setSel(null)}
            onSave={async (accId, c) => { if (await p.onSaveContact(contact?.id ?? null, accId, c)) { if (contact) setEditing(false); else setSel(null); } }} />
        ) : sel?.kind === 'new-group' || (group && editing) ? (
          <GroupForm key={group?.id ?? 'new'} group={group} people={p.people}
            onCancel={() => group ? setEditing(false) : setSel(null)}
            onSave={async (g) => { const id = await p.onSaveGroup({ ...g, id: group?.id }); if (id) { setSel({ kind: 'group', id }); setEditing(false); } }} />
        ) : group ? (
          <div className="c-card">
            <div className="big" style={{ background: group.color || 'var(--accent-strong)' }}><Users size={34} /></div>
            <h1>{group.name}</h1>
            <div className="sub">{plural(group.members.length, '1 person', '{0} personer')}</div>
            <div className="ct-buttons">
              <button className="tb-btn tb-primary" disabled={!group.members.length} onClick={() => p.onMail(group.members.map((m) => m.email).join(', '))}><Mail size={16} /> {tl("Send e-post til gruppen")}</button>
              <button className="tb-btn" onClick={() => setEditing(true)}><Pencil size={15} /> {tl("Rediger")}</button>
              <button className="tb-btn" onClick={() => p.onDeleteGroup(group)}><Trash2 size={15} /> {tl("Slett")}</button>
            </div>
            <div className="ct-members">
              {group.members.length === 0 && <div className="ct-hint">{tl("Gruppen er tom. Trykk Rediger for å legge til personer.")}</div>}
              {group.members.map((m) => (
                <div key={m.email} className="c-row static">
                  <div className="av" style={{ background: colorFor(m.email) }}>{initials(m.name || m.email)}</div>
                  <div>{m.name || m.email}<small>{m.name ? m.email : ''}</small></div>
                  <button className="icon-btn" title={tl("Send e-post")} onClick={() => p.onMail(m.email)}><Mail size={15} /></button>
                </div>
              ))}
            </div>
          </div>
        ) : contact ? (
          <div className="c-card">
            <div className="big" style={{ background: colorFor(contact.email || contact.name) }}>{initials(contact.name)}</div>
            <h1>{contact.name}</h1>
            <div className="sub">{[contact.title, contact.company].filter(Boolean).join(' · ')}</div>
            <div className="ct-buttons">
              {contact.email && <button className="tb-btn tb-primary" onClick={() => p.onMail(contact.email)}><Mail size={16} /> {tl("Send e-post")}</button>}
              <button className="tb-btn" onClick={() => setEditing(true)}><Pencil size={15} /> {tl("Rediger")}</button>
              <button className="tb-btn" onClick={() => p.onDeleteContact(contact)}><Trash2 size={15} /> {tl("Slett")}</button>
            </div>
            <dl className="c-props">
              {contact.email && (<><dt>{tl("E-post")}</dt><dd><a href={`mailto:${contact.email}`} onClick={(e) => { e.preventDefault(); p.onMail(contact.email); }}>{contact.email}</a></dd></>)}
              {contact.phone && (<><dt>{tl("Telefon")}</dt><dd>{contact.phone}</dd></>)}
              {contact.company && (<><dt>{tl("Firma")}</dt><dd>{contact.company}</dd></>)}
              {contact.title && (<><dt>{tl("Stilling")}</dt><dd>{contact.title}</dd></>)}
              {contact.notes && (<><dt>{tl("Notater")}</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{contact.notes}</dd></>)}
              {groups.some((g) => g.members.some((m) => m.email.toLowerCase() === contact.email?.toLowerCase())) && (<><dt>{tl("Grupper")}</dt>
                <dd>{groups.filter((g) => g.members.some((m) => m.email.toLowerCase() === contact.email?.toLowerCase())).map((g) => g.name).join(', ')}</dd></>)}
              <dt>{tl("Lagret")}</dt><dd>{where(contact, accounts)}</dd>
            </dl>
          </div>
        ) : (
          <div className="empty"><div><Users size={48} strokeWidth={1.2} /><div>{contacts.length ? tl("Velg en kontakt") : tl("Ingen kontakter ennå")}</div>
            <div style={{ marginTop: 14, display: 'flex', gap: 8, justifyContent: 'center' }}>
              <button className="tb-btn tb-primary" onClick={() => pick({ kind: 'new-contact' })}><UserPlus size={15} /> {tl("Ny kontakt")}</button>
              <button className="tb-btn" onClick={() => pick({ kind: 'new-group' })}><UsersRound size={15} /> {tl("Ny gruppe")}</button>
            </div></div></div>
        )}
      </section>
    </>
  );
}

function ContactForm({ contact, accounts, onSave, onCancel }: { contact: Contact | null; accounts: Account[]; onSave: (accountId: string | null, c: Partial<Contact>) => void; onCancel: () => void }) {
  const [f, setF] = useState<Partial<Contact>>(contact ?? { name: '', email: '', phone: '', company: '', title: '', notes: '' });
  const [acc, setAcc] = useState<string>(contact?.accountId ?? '');
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Contact) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));
  const ok = !!f.name?.trim() && (!f.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()));
  const submit = async () => { if (!ok || busy) return; setBusy(true); try { await onSave(acc || null, { ...f, name: f.name!.trim(), email: f.email?.trim() }); } finally { setBusy(false); } };
  return (
    <form className="ct-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1>{contact ? tl("Rediger kontakt") : tl("Ny kontakt")}</h1>
      <label>{tl("Navn")}<input autoFocus value={f.name ?? ''} onChange={set('name')} /></label>
      <label>{tl("E-post")}<input type="email" value={f.email ?? ''} onChange={set('email')} /></label>
      <label>{tl("Telefon")}<input value={f.phone ?? ''} onChange={set('phone')} /></label>
      <label>{tl("Firma")}<input value={f.company ?? ''} onChange={set('company')} /></label>
      <label>{tl("Stilling")}<input value={f.title ?? ''} onChange={set('title')} /></label>
      <label>{tl("Notater")}<textarea rows={3} value={f.notes ?? ''} onChange={set('notes')} /></label>
      {!contact && (
        <label>{tl("Lagre i")}
          <select value={acc} onChange={(e) => setAcc(e.target.value)}>
            <option value="">{tl("Bare i ViddeMail")}</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.email}</option>)}
          </select>
        </label>
      )}
      <div className="ct-buttons">
        <button type="submit" className="tb-btn tb-primary" disabled={!ok || busy}>{busy ? tl("Lagrer …") : tl("Lagre")}</button>
        <button type="button" className="tb-btn" onClick={onCancel}>{tl("Avbryt")}</button>
      </div>
    </form>
  );
}

function GroupForm({ group, people, onSave, onCancel }: { group: ContactGroup | null; people: Person[]; onSave: (g: Partial<ContactGroup>) => void; onCancel: () => void }) {
  const [name, setName] = useState(group?.name ?? '');
  const [members, setMembers] = useState<{ email: string; name: string }[]>(group?.members ?? []);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const has = new Set(members.map((m) => m.email.toLowerCase()));
  const s = q.trim().toLowerCase();
  const hits = s ? people.filter((x) => !x.members && !has.has(x.email.toLowerCase()) && (x.name.toLowerCase().includes(s) || x.email.toLowerCase().includes(s))).slice(0, 8) : [];
  const typed = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(q.trim()) && !has.has(s) ? q.trim() : null;
  const add = (m: { email: string; name: string }) => { setMembers((x) => [...x, m]); setQ(''); };
  const submit = async () => { if (!name.trim() || busy) return; setBusy(true); try { await onSave({ name: name.trim(), members }); } finally { setBusy(false); } };
  return (
    <form className="ct-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1>{group ? tl("Rediger gruppe") : tl("Ny gruppe")}</h1>
      <label>{tl("Gruppenavn")}<input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={tl("For eksempel Styret")} /></label>
      <label>{tl("Legg til personer")}
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tl("Navn eller e-postadresse")}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (hits[0]) add({ email: hits[0].email, name: hits[0].name }); else if (typed) add({ email: typed, name: '' }); } }} />
      </label>
      {(hits.length > 0 || typed) && (
        <div className="ct-hits">
          {hits.map((h) => (
            <button type="button" key={h.email} onClick={() => add({ email: h.email, name: h.name })}>
              <span className="av" style={{ background: colorFor(h.email) }}>{initials(h.name)}</span><span><b>{h.name}</b><small>{h.email}</small></span>
            </button>
          ))}
          {typed && !hits.some((h) => h.email.toLowerCase() === s) && (
            <button type="button" onClick={() => add({ email: typed, name: '' })}><span className="av"><Plus size={14} /></span><span><b>{tl("Legg til {0}", typed)}</b></span></button>
          )}
        </div>
      )}
      <div className="ct-members">
        <div className="ct-section">{tl("Medlemmer")} <span>{members.length}</span></div>
        {members.map((m) => (
          <div key={m.email} className="c-row static">
            <div className="av" style={{ background: colorFor(m.email) }}>{initials(m.name || m.email)}</div>
            <div>{m.name || m.email}<small>{m.name ? m.email : ''}</small></div>
            <button type="button" className="icon-btn" title={tl("Fjern fra gruppen")} onClick={() => setMembers((x) => x.filter((y) => y.email !== m.email))}><X size={15} /></button>
          </div>
        ))}
      </div>
      <div className="ct-buttons">
        <button type="submit" className="tb-btn tb-primary" disabled={!name.trim() || busy}>{busy ? tl("Lagrer …") : tl("Lagre gruppe")}</button>
        <button type="button" className="tb-btn" onClick={onCancel}>{tl("Avbryt")}</button>
      </div>
    </form>
  );
}
