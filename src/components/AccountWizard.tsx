import { tl } from '../i18n';
import { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, KeyRound, Loader2, X, XCircle } from 'lucide-react';
import { nm, type Discovery, type ServerCfg } from '../backend';

interface Props {
  onClose: () => void;
  onAdded: (id: string) => void;
}

type Step = 'email' | 'password' | 'oauth';

/** Legg til konto: skriv inn adressen, så finner Nordmail oppsettet selv. */
export function AccountWizard({ onClose, onAdded }: Props) {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [disc, setDisc] = useState<Discovery | null>(null);
  const [imap, setImap] = useState<ServerCfg>({ host: '', port: 993, secure: true });
  const [smtp, setSmtp] = useState<ServerCfg>({ host: '', port: 587, secure: false, starttls: true });
  const [advanced, setAdvanced] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [test, setTest] = useState<{ imap: string; smtp: string } | null>(null);
  const [oauthReady, setOauthReady] = useState<{ microsoft: boolean; google: boolean } | null>(null);

  const findSettings = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError(tl("Skriv inn en gyldig e-postadresse.")); return; }
    setBusy(true); setError('');
    try {
      const d = await nm!.accounts.discover(email);
      setDisc(d);
      setImap({ ...d.imap, user: d.imap.user || email });
      setSmtp({ ...d.smtp, user: d.smtp.user || email });
      if (d.auth === 'oauth') setOauthReady(await nm!.oauth.ready());
      setStep(d.auth === 'oauth' ? 'oauth' : 'password');
      if (d.source === 'gjetning') setAdvanced(true);
    } catch (e) { setError(String((e as Error).message)); }
    setBusy(false);
  };

  const addWithPassword = async () => {
    setBusy(true); setError(''); setTest(null);
    try {
      const config = { auth: 'password', serverSavesSent: !!disc?.serverSavesSent, imap, smtp };
      const r = await nm!.accounts.add({ name: name || email, email, kind: disc?.kind || 'imap', config, password });
      if (r.ok && r.id) onAdded(r.id);
      else { setTest(r.test ?? null); setAdvanced(true); }
    } catch (e) { setError(String((e as Error).message)); }
    setBusy(false);
  };

  const signIn = async () => {
    setBusy(true); setError('');
    try {
      const r = await nm!.accounts.oauth(disc?.provider === 'gmail' ? 'google' : 'microsoft', email);
      if (r.ok && r.id) onAdded(r.id);
    } catch (e) { setError(String((e as Error).message)); }
    setBusy(false);
  };

  const server = (label: string, v: ServerCfg, set: (v: ServerCfg) => void, isSmtp: boolean) => (
    <fieldset className="srv">
      <legend>{label}</legend>
      <div className="srv-grid">
        <label>{tl("Server")}<input className="s-input" value={v.host} onChange={(e) => set({ ...v, host: e.target.value.trim() })} /></label>
        <label>{tl("Port")}<input className="s-input" type="number" value={v.port} onChange={(e) => set({ ...v, port: Number(e.target.value) })} /></label>
        <label>{tl("Kryptering")}
          <select className="s-input" value={v.secure ? 'ssl' : v.starttls === false ? 'none' : 'starttls'}
            onChange={(e) => set({ ...v, secure: e.target.value === 'ssl', starttls: e.target.value === 'starttls' })}>
            <option value="ssl">{tl("SSL/TLS")}</option>
            <option value="starttls">{tl("STARTTLS")}</option>
            <option value="none">{tl("Ingen (ikke anbefalt)")}</option>
          </select>
        </label>
        <label>{tl("Brukernavn")}<input className="s-input" value={v.user || ''} onChange={(e) => set({ ...v, user: e.target.value.trim() })} /></label>
      </div>
      {test && <div className={`srv-test ${test[isSmtp ? 'smtp' : 'imap'] === 'ok' ? 'ok' : 'bad'}`}>
        {test[isSmtp ? 'smtp' : 'imap'] === 'ok' ? <CheckCircle2 size={15} /> : <XCircle size={15} />} {test[isSmtp ? 'smtp' : 'imap'] === 'ok' ? tl("Tilkoblingen virker") : test[isSmtp ? 'smtp' : 'imap']}
      </div>}
    </fieldset>
  );

  return (
    <div className="compose-backdrop dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="wizard" onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onClose(); }}>
        <div className="compose-head"><b>{tl("Legg til konto")}</b><button className="icon-btn" onClick={onClose} disabled={busy}><X size={18} /></button></div>
        <div className="wizard-body">
          {step === 'email' && (
            <form onSubmit={(e) => { e.preventDefault(); findSettings(); }}>
              <p className="lead">{tl("Skriv inn e-postadressen, så finner Nordmail innstillingene selv.")}</p>
              <label className="s-label">{tl("Navn som vises for mottakerne")}</label>
              <input className="s-input" value={name} onChange={(e) => setName(e.target.value)} placeholder={tl("Navnet ditt")} />
              <label className="s-label">{tl("E-postadresse")}</label>
              <input className="s-input" autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value.trim())} placeholder={tl("navn@eksempel.no")} />
              <div className="dialog-actions"><button className="s-btn primary" disabled={busy}>{busy ? <Loader2 size={16} className="spin" /> : null} {tl("Fortsett")}</button></div>
            </form>
          )}

          {step === 'oauth' && disc && disc.provider === 'microsoft' && oauthReady && !oauthReady.microsoft && (
            <div>
              <p className="lead"><b>{email}</b> {tl("er en Microsoft-konto.")}</p>
              <p className="hint">{tl("Microsoft slipper bare inn e-postprogram som er registrert hos dem. Nordmail er ikke registrert ennå, så Microsoft-kontoer kan ikke legges til i denne versjonen. Det kommer i en oppdatering.")}</p>
              <p className="hint">{tl("Eget domene, Gmail og andre IMAP-kontoer virker allerede.")}</p>
              <div className="dialog-actions"><button className="s-btn" onClick={() => setStep('email')}>{tl("Tilbake")}</button></div>
            </div>
          )}
          {step === 'oauth' && disc && !(disc.provider === 'microsoft' && oauthReady && !oauthReady.microsoft) && (
            <div>
              <p className="lead">
                {disc.provider === 'gmail' ? tl("Google") : tl("Microsoft")} {tl("krever at du logger inn i nettleseren. Nordmail ser aldri passordet ditt; du får en nøkkel som bare gir tilgang til e-posten, og den lagres kryptert.")}
              </p>
              {disc.provider === 'microsoft' && (
                <p className="hint">{tl("Jobbkontoer (Microsoft 365): noen bedrifter krever at IT-avdelingen godkjenner nye e-postprogram. Får du beskjed om det, må IT godkjenne Nordmail.")}</p>
              )}
              <button className="s-btn primary big" onClick={signIn} disabled={busy}>
                {busy ? <Loader2 size={16} className="spin" /> : <KeyRound size={16} />} {tl("Logg inn hos")}{' '}{disc.provider === 'gmail' ? tl("Google") : tl("Microsoft")}
              </button>
              {busy && <p className="hint">{tl("Fullfør innloggingen i nettleseren som åpnet seg …")}</p>}
              {disc.provider === 'gmail' && (
                <p className="hint">{tl("Du kan også bruke et")}{' '}<b>{tl("app-passord")}</b> {tl("fra Google-kontoen din:")}{' '}<button className="link-btn" onClick={() => setStep('password')}>{tl("bruk app-passord i stedet")}</button></p>
              )}
            </div>
          )}

          {step === 'password' && (
            <form onSubmit={(e) => { e.preventDefault(); addWithPassword(); }}>
              <p className="lead">{email}{disc?.source === 'gjetning' ? tl(" · fant ikke oppsettet automatisk, sjekk serverne under") : ''}</p>
              {disc?.source === 'gjetning' && disc?.mx && <p className="hint">{tl('E-posten for domenet tas imot av {0}. Spør leverandøren om IMAP- og SMTP-serverne hvis det ikke virker.', disc.mx)}</p>}
              <label className="s-label">{disc?.provider === 'gmail' ? tl("App-passord fra Google (16 tegn)") : tl("Passord")}</label>
              <input className="s-input" autoFocus type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
              {disc?.provider === 'gmail' && <p className="hint">{tl("Lag app-passordet under Google-konto → Sikkerhet → App-passord (krever totrinnsbekreftelse).")}</p>}
              <button type="button" className="link-btn adv" onClick={() => setAdvanced((a) => !a)}>
                {advanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />} {tl("Serverinnstillinger")}
              </button>
              {advanced && <>{server(tl("Innkommende (IMAP)"), imap, setImap, false)}{server(tl("Utgående (SMTP)"), smtp, setSmtp, true)}</>}
              <div className="dialog-actions">
                <button type="button" className="s-btn" onClick={() => setStep('email')} disabled={busy}>{tl("Tilbake")}</button>
                <button className="s-btn primary" disabled={busy || !password}>{busy ? <Loader2 size={16} className="spin" /> : null} {tl("Test og legg til")}</button>
              </div>
            </form>
          )}
          {error && <div className="c-error" style={{ margin: '12px 0 0' }}>{error}</div>}
        </div>
      </div>
    </div>
  );
}
