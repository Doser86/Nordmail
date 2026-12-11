import { tl } from '../i18n';
import { useEffect, useState } from 'react';
import { Loader2, Share2, Trash2 } from 'lucide-react';
import { nm, type CalendarShare, type LiveCalendar } from '../backend';

const ROLES: { id: string; label: () => string }[] = [
  { id: 'read', label: () => tl('Kan se alle detaljer') },
  { id: 'write', label: () => tl('Kan redigere') },
  { id: 'freeBusyRead', label: () => tl('Kan se når jeg er opptatt') },
];

/** Del en kalender med andre. Den andre får tilgang hos Microsoft og ser kalenderen i sitt eget program. */
export function ShareDialog({ calendar, onClose, toast }: { calendar: LiveCalendar; onClose: () => void; toast: (t: string) => void }) {
  const [shares, setShares] = useState<CalendarShare[] | null>(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('read');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { nm!.calendar.shares(calendar.id).then(setShares).catch((e) => { setShares([]); setError(String(e.message || e)); }); }, [calendar.id]);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const add = async () => {
    if (!valid) return;
    setBusy(true); setError('');
    try { setShares(await nm!.calendar.share(calendar.id, email.trim(), role)); toast(tl('Kalenderen er delt med {0}', email.trim())); setEmail(''); }
    catch (e) { setError(String((e as Error).message || e)); }
    setBusy(false);
  };
  return (
    <div className="compose-backdrop dialog-backdrop" onMouseDown={(x) => x.target === x.currentTarget && onClose()} onKeyDown={(x) => { if (x.key === 'Escape') onClose(); }}>
      <div className="dialog share-dialog">
        <h3><Share2 size={17} /> {tl('Del «{0}»', calendar.name)}</h3>
        <p className="hint">{tl('Personen får tilgang via Microsoft og legger til kalenderen i sitt eget e-postprogram.')}</p>
        <form className="share-add" onSubmit={(x) => { x.preventDefault(); add(); }}>
          <input className="s-input" autoFocus placeholder={tl('E-postadresse')} value={email} onChange={(x) => setEmail(x.target.value)} />
          <select className="s-input" value={role} onChange={(x) => setRole(x.target.value)}>{ROLES.map((r) => <option key={r.id} value={r.id}>{r.label()}</option>)}</select>
          <button className="s-btn primary" disabled={!valid || busy}>{busy ? <Loader2 size={14} className="spin" /> : tl('Del')}</button>
        </form>
        {error && <p className="err">{error}</p>}
        <label className="s-label">{tl('Delt med')}</label>
        {shares === null ? <p className="hint"><Loader2 size={14} className="spin" /> {tl('Henter …')}</p>
          : shares.length === 0 ? <p className="hint">{tl('Ikke delt med noen ennå.')}</p>
            : shares.map((s) => (
              <div key={s.id} className="share-row">
                <div className="grow"><b>{s.name && s.name !== s.email ? s.name : s.email}</b>{s.name && s.name !== s.email && <small>{s.email}</small>}</div>
                <small>{ROLES.find((r) => r.id === s.role)?.label() ?? s.role}</small>
                <button className="icon-btn small" title={tl('Fjern tilgangen')} onClick={async () => { try { setShares(await nm!.calendar.unshare(calendar.id, s.id)); } catch (e) { setError(String((e as Error).message || e)); } }}><Trash2 size={14} /></button>
              </div>
            ))}
        <div className="dialog-actions"><button className="s-btn" onClick={onClose}>{tl('Lukk')}</button></div>
      </div>
    </div>
  );
}
