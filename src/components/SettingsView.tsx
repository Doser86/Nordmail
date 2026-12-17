import { tl, plural, locale, LANGS, getLang, getLangPref, setLang, type Lang } from '../i18n';
import { useEffect, useState } from 'react';
import { BACKGROUNDS, imageFileToBg, type BgPref } from '../backgrounds';
import { STILER, OPPSETT, type Stil, type Oppsett } from '../stiler';
import {
  AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CalendarDays, CheckCircle2, Info, Keyboard, Loader2, Palette, PenLine, Plus,
  RefreshCw, Shield, Trash2, UserRound, Workflow, Play, ImagePlus,
} from 'lucide-react';
import type { Account, Category, Folder, Signature, Theme } from '../types';
import { nm, type AccountInfo, type Rule } from '../backend';
import { Dialog, type DialogState } from './Dialog';
import { RichEditor } from './RichEditor';
import logo from '../assets/nordmail-icon.svg';

export type ThemePref = 'dark' | 'light' | 'system';

interface Props {
  live: boolean;
  accounts: (Account & Partial<AccountInfo>)[];
  folders: Folder[];
  categories: Category[];
  signatures: Signature[];
  onSignatures: (s: Signature[]) => void;
  sigDefaults: Record<string, string>;
  onSigDefaults: (d: Record<string, string>) => void;
  themePref: ThemePref;
  onThemePref: (t: ThemePref) => void;
  oppsett: Oppsett;
  onOppsett: (o: Oppsett) => void;
  stil: Stil;
  onStil: (s: Stil) => void;
  theme: Theme;
  bg: BgPref;
  onBg: (p: BgPref) => void;
  shortcuts: [string, string][];
  version: string;
  onCheckUpdate?: () => void;
  syncing: Set<string>;
  onAddAccount: () => void;
  onAccountsChanged: () => void;
  onUpdateAccount: (id: string, p: { name?: string; displayName?: string; group?: string | null; color?: string }) => void;
  toast: (text: string) => void;
}

type Section = 'kontoer' | 'signaturer' | 'utseende' | 'regler' | 'import' | 'personvern' | 'snarveier' | 'om';

const kindLabel: Record<Account['kind'], string> = { outlook: 'Outlook.com', microsoft365: 'Microsoft 365', gmail: 'Gmail', imap: tl("IMAP / SMTP") };
const Soon = ({ text }: { text: string }) => <span className="soon">{text}</span>;
const ago = (t?: number | null) => {
  if (!t) return tl('aldri');
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? tl('nå nettopp') : m < 60 ? tl('for {0} min siden', m) : new Date(t).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

const FIELD_LABEL: Record<Rule['conditions'][number]['field'], string> = { from: tl("Avsender"), to: tl("Mottaker"), subject: tl("Emne"), body: tl("Innhold"), any: tl("Hvor som helst"), hasAttachment: tl("Har vedlegg") };
const OP_LABEL: Record<Rule['conditions'][number]['op'], string> = { contains: tl('inneholder'), notContains: tl('inneholder ikke'), equals: tl('er lik'), startsWith: tl('starter med'), endsWith: tl('slutter med') };
const ACTION_LABEL: Record<Rule['actions'][number]['type'], string> = { move: tl("Flytt til mappe"), markRead: tl("Merk som lest"), flag: tl("Flagg"), pin: tl("Fest øverst"), category: tl("Sett kategori"), delete: tl("Slett") };

export function SettingsView(p: Props) {
  const [section, setSection] = useState<Section>('kontoer');
  const [sigSel, setSigSel] = useState(p.signatures[0]?.id ?? '');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [info, setInfo] = useState<{ version: string; secureStorage: boolean; storageBackend: string; mailto: boolean } | null>(null);
  const [oauthCfg, setOauthCfg] = useState<{ microsoft: { clientId?: string }; google: { clientId?: string; clientSecret?: string } }>({ microsoft: {}, google: {} });
  const [prefs, setPrefs] = useState<Record<string, unknown>>({});
  const [rules, setRules] = useState<Rule[]>([]);
  const [editRule, setEditRule] = useState<Rule | null>(null);
  const [davFor, setDavFor] = useState<string | null>(null);
  const [editAcc, setEditAcc] = useState<string | null>(null);
  const [dav, setDav] = useState({ url: '', user: '', password: '' });
  const [busy, setBusy] = useState('');
  const [ioAccount, setIoAccount] = useState(p.accounts[0]?.id ?? '');
  const [ioFolder, setIoFolder] = useState('');

  const sig = p.signatures.find((s) => s.id === sigSel);

  useEffect(() => {
    if (!p.live || !nm) return;
    nm.app.info().then(setInfo).catch(() => {});
    nm.oauth.get().then(setOauthCfg).catch(() => {});
    nm.rules.list().then(setRules).catch(() => {});
    Promise.all(['notifications', 'minimizeToTray', 'eksterneBilder'].map((k) => nm!.settings.get(k).then((v) => [k, v] as const)))
      .then((l) => setPrefs(Object.fromEntries(l))).catch(() => {});
  }, [p.live]);

  useEffect(() => { if (!ioAccount && p.accounts[0]) setIoAccount(p.accounts[0].id); }, [p.accounts, ioAccount]);

  const run = async (label: string, fn: () => Promise<unknown>, ok?: (r: unknown) => string) => {
    setBusy(label);
    try { const r = await fn(); if (ok && r !== null) p.toast(ok(r)); }
    catch (e) { p.toast(String((e as Error).message)); }
    setBusy('');
  };
  const setPref = (k: string, v: unknown) => { setPrefs((x) => ({ ...x, [k]: v })); nm?.settings.set(k, v); };

  const nav: [Section, string, typeof Info][] = [
    ['kontoer', tl("Kontoer"), UserRound], ['signaturer', tl("Signaturer"), PenLine], ['utseende', tl("Utseende og varsler"), Palette],
    ['regler', tl("Regler"), Workflow], ['import', tl("Import og eksport"), ArrowDownToLine], ['personvern', tl("Personvern og sikkerhet"), Shield],
    ['snarveier', tl("Hurtigtaster"), Keyboard], ['om', tl("Om ViddeMail"), Info],
  ];

  const updateSig = (patch: Partial<Signature>) => p.onSignatures(p.signatures.map((s) => (s.id === sigSel ? { ...s, ...patch } : s)));
  const accFolders = (accountId: string) => p.folders.filter((f) => f.accountId === accountId);
  const folderLabel = (f: Folder) => { const d = (x: Folder): number => (x.parentId ? 1 + d(p.folders.find((y) => y.id === x.parentId) ?? { ...x, parentId: undefined }) : 0); return `${'   '.repeat(d(f))}${f.name}`; };

  const saveRule = async (r: Rule) => {
    if (!r.name.trim()) { p.toast(tl("Gi regelen et navn")); return; }
    if (!r.conditions.length || !r.actions.length) { p.toast(tl("Regelen trenger minst én betingelse og én handling")); return; }
    if (r.actions.some((a) => (a.type === 'move' || a.type === 'category') && !a.value)) { p.toast(tl("Velg mappe eller kategori for handlingen")); return; }
    await nm!.rules.save(r);
    setRules(await nm!.rules.list());
    setEditRule(null);
    p.toast(tl("Regelen er lagret"));
  };

  return (
    <>
      <nav className="pane folders settings-nav" style={{ width: 270, flex: 'none' }}>
        <div className="settings-title">{tl("Innstillinger")}</div>
        <div className="folders-scroll">
          {nav.map(([id, label, Icon]) => (
            <button key={id} className={`f-item ${section === id ? 'active' : ''}`} onClick={() => setSection(id)}>
              <Icon size={17} strokeWidth={1.7} /> <span className="name">{label}</span>
            </button>
          ))}
        </div>
      </nav>

      <section className="pane reader">
        <div className="reader-scroll settings">
          {/* ---------------- Kontoer ---------------- */}
          {section === 'kontoer' && (
            <>
              <h1>{tl("Kontoer")}</h1>
              {!p.live && <p className="lead">{tl("Dette er testkontoer. I skrivebordsappen legger du til ekte kontoer her.")}</p>}
              <div className="s-list">
                {p.accounts.map((a) => (<div key={a.id}>
                  <div className="s-row">
                    <span className="acc-dot big" style={{ background: a.color }} />
                    <div className="grow">
                      <b>{a.name}</b>
                      <small>{a.email} · {kindLabel[a.kind]}{p.live ? tl(" · synket {0}", ago(a.lastSync)) : ''}</small>
                      {a.lastError && <small className="err full" title={a.lastError}><AlertTriangle size={12} /> {a.lastError}</small>}
                    </div>
                    {p.live ? (
                      <>
                        <button className="icon-btn" title={tl("Synkroniser nå")} onClick={() => nm!.mail.sync(a.id).catch((e) => p.toast(String(e.message)))}>
                          {p.syncing.has(a.id) ? <Loader2 size={17} className="spin" /> : <RefreshCw size={17} />}
                        </button>
                        <button className="icon-btn" title={tl("Kalender og kontakter (CalDAV/CardDAV)")} onClick={() => { setDavFor(a.id); setDav({ url: '', user: a.email, password: '' }); }}><CalendarDays size={17} /></button>
                        {a.needsLogin && <button className="s-btn" onClick={() => run('login', () => nm!.accounts.oauth(a.kind === 'gmail' ? 'google' : 'microsoft', a.email, a.id), () => tl("Innlogget"))}>{tl("Logg inn på nytt")}</button>}
                        <button className="icon-btn danger" title={tl("Fjern kontoen fra ViddeMail")} onClick={() => setDialog({
                          title: tl("Fjerne {0}?", a.email), message: tl("Kontoen og den lokale kopien av e-posten fjernes fra ViddeMail. Ingenting slettes på serveren."),
                          confirmLabel: tl("Fjern kontoen"), danger: true, onConfirm: () => run('rm', () => nm!.accounts.remove(a.id).then(p.onAccountsChanged), () => tl("Kontoen er fjernet")),
                        })}><Trash2 size={17} /></button>
                      </>
                    ) : <span className="pill">{tl("Testdata")}</span>}
                    <button className="s-btn" onClick={() => setEditAcc(editAcc === a.id ? null : a.id)}>{editAcc === a.id ? tl("Lukk") : tl("Endre")}</button>
                  </div>
                  {editAcc === a.id && (
                    <div className="acc-edit">
                      <label>{tl("Navn i ViddeMail")}<input className="s-input" defaultValue={a.name} onBlur={(e) => e.target.value.trim() && e.target.value !== a.name && p.onUpdateAccount(a.id, { name: e.target.value.trim() })} /></label>
                      <label>{tl("Navnet mottakerne ser")}<input className="s-input" defaultValue={a.displayName ?? a.name} onBlur={(e) => p.onUpdateAccount(a.id, { displayName: e.target.value.trim() })} /></label>
                      <label>{tl("Gruppe (f.eks. bedriften)")}
                        <input className="s-input" list="nm-groups" defaultValue={a.group ?? ''} placeholder={tl("Ingen gruppe")} onBlur={(e) => (e.target.value.trim() || null) !== (a.group ?? null) && p.onUpdateAccount(a.id, { group: e.target.value.trim() || null })} />
                      </label>
                      <label>{tl("Farge")}
                        <span className="swatches">{['#8b5cf6', '#6366f1', '#3b82f6', '#14b8a6', '#10b981', '#f59e0b', '#ef4444', '#ec4899'].map((c) => (
                          <button key={c} className={`swatch ${a.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => p.onUpdateAccount(a.id, { color: c })} title={c} />
                        ))}</span>
                      </label>
                    </div>
                  )}
                </div>))}
                <datalist id="nm-groups">{[...new Set(p.accounts.map((a) => a.group).filter(Boolean))].map((g) => <option key={g as string} value={g as string} />)}</datalist>
              </div>
              <button className="s-btn primary" disabled={!p.live} onClick={p.onAddAccount}><Plus size={16} /> {tl("Legg til konto")}</button>
              {!p.live && <Soon text={tl("i skrivebordsappen")} />}

              {davFor && (
                <div className="s-card" style={{ marginTop: 18, maxWidth: 560 }}>
                  <b>{tl("Kalender og kontakter for")}{' '}{p.accounts.find((a) => a.id === davFor)?.email}</b>
                  <small>{tl("CalDAV/CardDAV-adressen finner du hos leverandøren (f.eks. Nextcloud: https://din-server/remote.php/dav). Microsoft- og Google-kalender kommer senere.")}</small>
                  <label className="s-label">{tl("Serveradresse")}</label>
                  <input className="s-input" value={dav.url} onChange={(e) => setDav({ ...dav, url: e.target.value.trim() })} placeholder={tl("https://din-server.no/remote.php/dav")} />
                  <label className="s-label">{tl("Brukernavn")}</label>
                  <input className="s-input" value={dav.user} onChange={(e) => setDav({ ...dav, user: e.target.value.trim() })} />
                  <label className="s-label">{tl("Passord (tomt = samme som e-postkontoen)")}</label>
                  <input className="s-input" type="password" value={dav.password} onChange={(e) => setDav({ ...dav, password: e.target.value })} />
                  <div className="dialog-actions">
                    <button className="s-btn" onClick={() => setDavFor(null)}>{tl("Avbryt")}</button>
                    <button className="s-btn" disabled={!dav.url || !!busy} onClick={() => run('davtest', () => nm!.dav.test(dav.url, dav.user, dav.password), (r) => {
                      const x = r as { caldav: number | string; carddav: number | string };
                      return tl("Kalendere: {0} · Adressebøker: {1}", typeof x.caldav === 'number' ? x.caldav : 'feil – ' + x.caldav, typeof x.carddav === 'number' ? x.carddav : 'feil – ' + x.carddav);
                    })}>{tl("Test")}</button>
                    <button className="s-btn primary" disabled={!dav.url || !!busy} onClick={() => run('dav', () => nm!.dav.configure(davFor, dav).then(() => setDavFor(null)), () => tl("Kalender og kontakter er koblet til"))}>
                      {busy === 'dav' && <Loader2 size={15} className="spin" />} {tl("Koble til")}</button>
                  </div>
                </div>
              )}

              {p.live && (
                <>
                  <details className="guide adv-box">
                  <summary>{tl("Avansert: egen app-registrering hos Microsoft eller Google")}</summary>
                  <p className="lead" style={{ marginTop: 10 }}>{tl("Trengs bare hvis du vil bruke din egen registrering i stedet for ViddeMails innebygde.")}</p>
                  <details className="guide">
                    <summary>{tl("Slik lager du klient-ID hos Microsoft")}</summary>
                    <ol>
                      <li>{tl("Gå til")}{' '}<b>{tl("portal.azure.com")}</b> {tl("→ Microsoft Entra ID → Appregistreringer → Ny registrering. Det krever en organisasjonskatalog (tenant); personlige kontoer alene kan ikke lenger registrere apper.")}</li>
                      <li>{tl("Navn:")}{' '}<i>ViddeMail</i>{tl(". Kontotyper:")}{' '}<i>{tl("Kontoer i hvilken som helst organisasjonskatalog og personlige Microsoft-kontoer")}</i>.</li>
                      <li>{tl("Omdirigerings-URI: velg")}{' '}<i>{tl("Offentlig klient/opprinnelig (mobil og skrivebord)")}</i> {tl("og skriv")}{' '}<code>{tl("http://localhost")}</code>.</li>
                      <li>{tl("Kopier")}{' '}<b>{tl("Program-ID (klient)")}</b> {tl("fra oversiktssiden og lim den inn under.")}</li>
                    </ol>
                  </details>
                  <label className="s-label">{tl("Microsoft klient-ID")}</label>
                  <input className="s-input" value={oauthCfg.microsoft.clientId || ''} placeholder="00000000-0000-0000-0000-000000000000"
                    onChange={(e) => setOauthCfg({ ...oauthCfg, microsoft: { clientId: e.target.value.trim() } })}
                    onBlur={() => nm!.oauth.set('microsoft', oauthCfg.microsoft)} />
                  <details className="guide">
                    <summary>{tl("Google: klient-ID (valgfritt – app-passord virker også)")}</summary>
                    <ol>
                      <li>{tl("Gå til")}{' '}<b>{tl("console.cloud.google.com")}</b> {tl("→ nytt prosjekt → API-er og tjenester → Aktiver")}{' '}<i>{tl("Gmail API")}</i>.</li>
                      <li>{tl("OAuth-samtykkeskjerm: Ekstern, legg deg selv til som testbruker.")}</li>
                      <li>{tl("Legitimasjon → Opprett → OAuth-klient-ID → Skrivebordsapp. Kopier klient-ID og klienthemmelighet.")}</li>
                    </ol>
                  </details>
                  <div className="srv-grid two">
                    <label>{tl("Google klient-ID")}<input className="s-input" value={oauthCfg.google.clientId || ''} onChange={(e) => setOauthCfg({ ...oauthCfg, google: { ...oauthCfg.google, clientId: e.target.value.trim() } })} onBlur={() => nm!.oauth.set('google', oauthCfg.google)} /></label>
                    <label>{tl("Klienthemmelighet")}<input className="s-input" value={oauthCfg.google.clientSecret || ''} onChange={(e) => setOauthCfg({ ...oauthCfg, google: { ...oauthCfg.google, clientSecret: e.target.value.trim() } })} onBlur={() => nm!.oauth.set('google', oauthCfg.google)} /></label>
                  </div>
                  </details>
                </>
              )}
            </>
          )}

          {/* ---------------- Signaturer ---------------- */}
          {section === 'signaturer' && (
            <>
              <h1>{tl("Signaturer")}</h1>
              <p className="lead">{tl("Velg signatur i skrivevinduet.")}{p.live ? tl(" Endringene lagres med en gang.") : ''}</p>
              <div className="sig-grid">
                <div className="s-list">
                  {p.signatures.map((s) => (
                    <button key={s.id} className={`f-item ${s.id === sigSel ? 'active' : ''}`} onClick={() => setSigSel(s.id)}><span className="name">{s.name}</span></button>
                  ))}
                  <button className="f-item" onClick={() => { const id = `sig-${Date.now()}`; p.onSignatures([...p.signatures, { id, name: tl('Ny signatur'), html: `${tl('Mvh')}<br>${p.accounts[0]?.name ?? ''}` }]); setSigSel(id); }}>
                    <Plus size={16} /> <span className="name">{tl("Ny signatur")}</span>
                  </button>
                </div>
                {sig && (
                  <div>
                    <label className="s-label">{tl("Navn")}</label>
                    <input className="s-input" value={sig.name} onChange={(e) => updateSig({ name: e.target.value })} />
                    <label className="s-label">{tl("Tekst – du kan sette inn logo og bilder, eller lime dem inn")}</label>
                    <RichEditor key={sig.id} html={sig.html} onChange={(html) => updateSig({ html })} />
                    <label className="s-label">{tl("Bruk som standard for")}</label>
                    <div className="sig-defaults">
                      {p.accounts.map((a) => (
                        <label key={a.id} className="s-check" style={{ margin: '4px 0' }}>
                          <input type="checkbox" checked={p.sigDefaults[a.id] === sig.id}
                            onChange={(e) => { const d = { ...p.sigDefaults }; if (e.target.checked) d[a.id] = sig.id; else delete d[a.id]; p.onSigDefaults(d); }} />
                          <span className="acc-dot" style={{ background: a.color, width: 8, height: 8, borderRadius: '50%' }} /> {a.email}
                        </label>
                      ))}
                    </div>
                    <button className="s-btn danger" onClick={() => { const rest = p.signatures.filter((s) => s.id !== sigSel); p.onSignatures(rest); setSigSel(rest[0]?.id ?? ''); }}>
                      <Trash2 size={16} /> {tl("Slett signatur")}</button>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ---------------- Utseende og varsler ---------------- */}
          {section === 'utseende' && (
            <>
              <h1>{tl("Utseende og varsler")}</h1>
              <label className="s-label">{tl("Tema")}</label>
              <div className="seg-choice">
                {([['dark', tl("Mørkt")], ['light', tl("Lyst")], ['system', tl("Følg systemet")]] as [ThemePref, string][]).map(([v, l]) => (
                  <button key={v} className={p.themePref === v ? 'on' : ''} onClick={() => p.onThemePref(v)}>{l}</button>
                ))}
              </div>
              <label className="s-label">{tl('Oppsett')}</label>
              <div className="stil-choices">
                {OPPSETT.map((x) => (
                  <button key={x.id} className={`stil-choice ${p.oppsett === x.id ? 'on' : ''}`} onClick={() => p.onOppsett(x.id)}>
                    <span className={`oppsett-prove ${x.id}`}><i /><i /><i /></span>
                    <span><b>{tl(x.navn)}</b><small>{tl(x.om)}</small></span>
                  </button>
                ))}
              </div>
              <label className="s-label">{tl('Stil')}</label>
              <div className="stil-choices">
                {STILER.map((x) => (
                  <button key={x.id} className={`stil-choice ${p.stil === x.id ? 'on' : ''}`} onClick={() => p.onStil(x.id)}>
                    <span className="stil-prove" style={{ background: x.flate, borderColor: x.kant }}><i style={{ background: x.farge }} /></span>
                    <span><b>{tl(x.navn)}</b><small>{tl(x.om)}</small></span>
                  </button>
                ))}
              </div>
              <label className="s-label">{tl('Bakgrunn')}</label>
              <div className="bg-choices">
                {BACKGROUNDS.map((b) => {
                  const u = b.preview(p.theme);
                  return (
                    <button key={b.id} className={`bg-choice ${p.bg.id === b.id ? 'on' : ''}`} onClick={() => p.onBg({ ...p.bg, id: b.id })}>
                      <span className="bg-thumb" style={u ? { backgroundImage: `url("${u}")` } : undefined} />
                      <span>{tl(b.name)}</span>
                    </button>
                  );
                })}
                <label className={`bg-choice ${p.bg.id === 'eget' ? 'on' : ''}`}>
                  <span className="bg-thumb own" style={p.bg.image ? { backgroundImage: `url("${p.bg.image}")` } : undefined}>{!p.bg.image && <ImagePlus size={20} />}</span>
                  <span>{tl('Eget bilde …')}</span>
                  <input type="file" accept="image/*" hidden onChange={async (e) => {
                    const f = e.target.files?.[0]; e.target.value = '';
                    if (!f) return;
                    try { p.onBg({ ...p.bg, id: 'eget', image: await imageFileToBg(f) }); } catch { p.toast(tl('Kunne ikke lese bildet')); }
                  }} />
                </label>
              </div>
              {p.bg.id !== 'rolig' && (
                <label className="s-range">{tl('Demp bakgrunnen')}
                  <input type="range" min={0} max={80} step={5} value={p.bg.dim} onChange={(e) => p.onBg({ ...p.bg, dim: Number(e.target.value) })} />
                  <span>{p.bg.dim} %</span>
                </label>
              )}
              <label className="s-label">{getLang() === 'nb' ? 'Språk · Language' : tl('Språk')}</label>
              <div className="seg-choice">
                {([['auto', tl('Følg systemet')], ...LANGS.map((l) => [l.id, l.name])] as [Lang | 'auto', string][]).map(([v, l]) => (
                  <button key={v} className={getLangPref() === v ? 'on' : ''} onClick={() => { nm?.settings.set('language', v); setLang(v); }}>{l}</button>
                ))}
              </div>
              {p.live && (
                <>
                  <label className="s-check"><input type="checkbox" checked={prefs.notifications !== false} onChange={(e) => setPref('notifications', e.target.checked)} /> {tl("Varsel på skrivebordet når det kommer ny e-post")}</label>
                  <label className="s-check"><input type="checkbox" checked={!!prefs.minimizeToTray} onChange={(e) => setPref('minimizeToTray', e.target.checked)} /> {tl("Behold ViddeMail i statusfeltet når vinduet lukkes")}</label>
                  <label className="s-label" style={{ marginTop: 10 }}>{tl("Bilder fra nettet i e-post")}</label>
                  {([['beskyttet', tl("Vis med beskyttelse – avsenderen får ikke vite når du åpner e-posten eller hvor du er (anbefalt)")], ['spor', tl("Spør først – bildene vises når du trykker «Vis bilder»")], ['alltid', tl("Vis alltid rett fra avsenderen – avsenderen kan se når du åpner e-posten")]] as const).map(([v, tekst]) => (
                    <label key={v} className="s-check"><input type="radio" name="eksterneBilder" checked={(prefs.eksterneBilder || 'beskyttet') === v} onChange={() => setPref('eksterneBilder', v)} /> {tekst}</label>
                  ))}
                  <label className="s-check"><input type="checkbox" checked={!!info?.mailto} onChange={(e) => nm!.app.setDefaultMail(e.target.checked).then(() => nm!.app.info().then(setInfo))} /> {tl("Bruk ViddeMail når jeg klikker på e-postlenker (mailto)")}</label>
                </>
              )}
            </>
          )}

          {/* ---------------- Regler ---------------- */}
          {section === 'regler' && (
            <>
              <h1>{tl("Regler")}</h1>
              <p className="lead">{tl("Regler kjøres automatisk på ny e-post i innboksen. Du kan også kjøre dem på en hel mappe.")}</p>
              {!p.live && <Soon text={tl("i skrivebordsappen")} />}
              {p.live && !editRule && (
                <>
                  <div className="s-list">
                    {rules.length === 0 && <div className="muted">{tl("Ingen regler ennå.")}</div>}
                    {rules.map((r) => (
                      <div className="s-row" key={r.id}>
                        <input type="checkbox" checked={r.enabled} title={tl("Aktiv")} onChange={async (e) => { await nm!.rules.save({ ...r, enabled: e.target.checked }); setRules(await nm!.rules.list()); }} />
                        <div className="grow">
                          <b>{r.name}</b>
                          <small>{tl("Hvis")}{' '}{r.conditions.map((c) => c.field === 'hasAttachment' ? tl('har vedlegg') : `${FIELD_LABEL[c.field].toLowerCase()} ${OP_LABEL[c.op]} «${c.value}»`).join(r.matchAll ? ` ${tl('og')} ` : ` ${tl('eller')} `)} → {r.actions.map((a) => ACTION_LABEL[a.type].toLowerCase() + (a.type === 'move' ? ` «${p.folders.find((f) => f.id === a.value)?.name ?? '?'}»` : a.type === 'category' ? ` «${p.categories.find((c) => c.id === a.value)?.name ?? a.value}»` : '')).join(', ')}</small>
                        </div>
                        <button className="icon-btn" title={tl("Kjør på innboksen nå")} onClick={() => {
                          const inbox = p.folders.find((f) => f.role === 'inbox' && (!r.accountId || f.accountId === r.accountId));
                          if (inbox) run('rule', () => nm!.rules.run(inbox.id, r.id), (n) => plural(n as number, 'Regelen traff 1 melding', "Regelen traff {0} meldinger"));
                        }}><Play size={16} /></button>
                        <button className="s-btn" onClick={() => setEditRule(r)}>{tl("Endre")}</button>
                        <button className="icon-btn danger" title={tl("Slett regel")} onClick={async () => { await nm!.rules.remove(r.id!); setRules(await nm!.rules.list()); }}><Trash2 size={16} /></button>
                      </div>
                    ))}
                  </div>
                  <button className="s-btn primary" onClick={() => setEditRule({ name: '', enabled: true, matchAll: true, conditions: [{ field: 'from', op: 'contains', value: '' }], actions: [{ type: 'move', value: '' }], stop: false, accountId: null })}>
                    <Plus size={16} /> {tl("Ny regel")}</button>
                </>
              )}
              {editRule && (
                <div className="rule-editor">
                  <label className="s-label">{tl("Navn")}</label>
                  <input className="s-input" value={editRule.name} onChange={(e) => setEditRule({ ...editRule, name: e.target.value })} placeholder={tl("F.eks. Fakturaer til egen mappe")} />
                  <label className="s-label">{tl("Gjelder konto")}</label>
                  <select className="s-input" value={editRule.accountId || ''} onChange={(e) => setEditRule({ ...editRule, accountId: e.target.value || null })}>
                    <option value="">{tl("Alle kontoer")}</option>
                    {p.accounts.map((a) => <option key={a.id} value={a.id}>{a.email}</option>)}
                  </select>
                  <label className="s-label">{tl("Når")}
                    <select className="inline-select" value={editRule.matchAll ? 'all' : 'any'} onChange={(e) => setEditRule({ ...editRule, matchAll: e.target.value === 'all' })}>
                      <option value="all">{tl("alle")}</option><option value="any">{tl("minst én")}</option>
                    </select> {tl("av disse stemmer:")}</label>
                  {editRule.conditions.map((c, i) => (
                    <div className="rule-row" key={i}>
                      <select className="s-input" value={c.field} onChange={(e) => { const x = [...editRule.conditions]; x[i] = { ...c, field: e.target.value as typeof c.field }; setEditRule({ ...editRule, conditions: x }); }}>
                        {Object.entries(FIELD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                      </select>
                      {c.field !== 'hasAttachment' && <>
                        <select className="s-input" value={c.op} onChange={(e) => { const x = [...editRule.conditions]; x[i] = { ...c, op: e.target.value as typeof c.op }; setEditRule({ ...editRule, conditions: x }); }}>
                          {Object.entries(OP_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        <input className="s-input" value={c.value} onChange={(e) => { const x = [...editRule.conditions]; x[i] = { ...c, value: e.target.value }; setEditRule({ ...editRule, conditions: x }); }} />
                      </>}
                      <button className="icon-btn" onClick={() => setEditRule({ ...editRule, conditions: editRule.conditions.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
                    </div>
                  ))}
                  <button className="link-btn" onClick={() => setEditRule({ ...editRule, conditions: [...editRule.conditions, { field: 'subject', op: 'contains', value: '' }] })}>{tl("+ Legg til betingelse")}</button>
                  <label className="s-label">{tl("Gjør dette:")}</label>
                  {editRule.actions.map((a, i) => {
                    const acc = editRule.accountId || p.accounts[0]?.id;
                    return (
                      <div className="rule-row" key={i}>
                        <select className="s-input" value={a.type} onChange={(e) => { const x = [...editRule.actions]; x[i] = { type: e.target.value as typeof a.type, value: '' }; setEditRule({ ...editRule, actions: x }); }}>
                          {Object.entries(ACTION_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                        {a.type === 'move' && (
                          <select className="s-input" value={a.value || ''} onChange={(e) => { const x = [...editRule.actions]; x[i] = { ...a, value: e.target.value }; setEditRule({ ...editRule, actions: x }); }}>
                            <option value="">{tl("Velg mappe …")}</option>
                            {(editRule.accountId ? accFolders(acc!) : p.folders).map((f) => <option key={f.id} value={f.id}>{editRule.accountId ? folderLabel(f) : `${p.accounts.find((x) => x.id === f.accountId)?.name}: ${f.name}`}</option>)}
                          </select>
                        )}
                        {a.type === 'category' && (
                          <select className="s-input" value={a.value || ''} onChange={(e) => { const x = [...editRule.actions]; x[i] = { ...a, value: e.target.value }; setEditRule({ ...editRule, actions: x }); }}>
                            <option value="">{tl("Velg kategori …")}</option>
                            {p.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                        )}
                        <button className="icon-btn" onClick={() => setEditRule({ ...editRule, actions: editRule.actions.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
                      </div>
                    );
                  })}
                  <button className="link-btn" onClick={() => setEditRule({ ...editRule, actions: [...editRule.actions, { type: 'markRead' }] })}>{tl("+ Legg til handling")}</button>
                  <label className="s-check"><input type="checkbox" checked={editRule.stop} onChange={(e) => setEditRule({ ...editRule, stop: e.target.checked })} /> {tl("Ikke kjør flere regler etter denne")}</label>
                  <div className="dialog-actions" style={{ justifyContent: 'flex-start' }}>
                    <button className="s-btn" onClick={() => setEditRule(null)}>{tl("Avbryt")}</button>
                    <button className="s-btn primary" onClick={() => saveRule(editRule)}>{tl("Lagre regel")}</button>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ---------------- Import og eksport ---------------- */}
          {section === 'import' && (
            <>
              <h1>{tl("Import og eksport")}</h1>
              <p className="lead">{tl("Flytt hele kontoer inn og ut av ViddeMail, med mapper, flagg, frister, kategorier, regler og signaturer. Mappene lagres som mbox, som også Thunderbird og andre kan lese.")}</p>
              {!p.live && <Soon text={tl("i skrivebordsappen")} />}
              {p.live && (
                <>
                  <div className="srv-grid two" style={{ maxWidth: 640 }}>
                    <label>{tl("Konto")}<select className="s-input" value={ioAccount} onChange={(e) => { setIoAccount(e.target.value); setIoFolder(''); }}>
                      {p.accounts.map((a) => <option key={a.id} value={a.id}>{a.email}</option>)}</select></label>
                    <label>{tl("Mappe (for mbox og enkeltfiler)")}<select className="s-input" value={ioFolder} onChange={(e) => setIoFolder(e.target.value)}>
                      <option value="">{tl("Velg mappe …")}</option>
                      {accFolders(ioAccount).map((f) => <option key={f.id} value={f.id}>{folderLabel(f)}</option>)}</select></label>
                  </div>
                  <div className="s-cards">
                    <div className="s-card">
                      <ArrowUpFromLine size={22} /><b>{tl("Eksporter")}</b>
                      <small>{tl("Hel konto som ViddeMail-arkiv, eller valgt mappe som mbox.")}</small>
                      <button className="s-btn" disabled={!ioAccount || !!busy} onClick={() => setDialog({
                        title: tl("Eksporter hel konto"), message: tl("Vil du ta med innloggingen? Skriv i så fall en passordfrase som krypterer den. La feltet stå tomt for å eksportere uten passord."),
                        input: '', placeholder: tl("Passordfrase (valgfritt)"), confirmLabel: tl("Eksporter"), cancelLabel: tl("Avbryt"), allowEmpty: true, password: true,
                        onConfirm: (pass) => run('exp', () => nm!.archive.exportAccount(ioAccount, pass || undefined), (r) => { const x = r as { messages: number; folders: number }; return tl("Eksportert {0} meldinger i {1} mapper", x.messages, x.folders); }),
                      })}>{tl("Eksporter hel konto …")}</button>
                      <button className="s-btn" disabled={!ioFolder || !!busy} onClick={() => run('mbox', () => nm!.archive.exportMbox(ioFolder), (r) => tl("Eksportert {0} meldinger", (r as { count: number }).count))}>{tl("Eksporter mappen som mbox …")}</button>
                    </div>
                    <div className="s-card">
                      <ArrowDownToLine size={22} /><b>{tl("Importer")}</b>
                      <small>{tl("ViddeMail-arkiv, mbox, .eml, Outlook .pst og .msg. Meldingene lastes opp til kontoen, så de finnes på alle enhetene dine.")}</small>
                      <button className="s-btn" disabled={!ioAccount || !!busy} onClick={() => run('impacc', () => nm!.archive.importAccount(ioAccount), (r) => { const x = r as { imported: number; failed: number }; return tl("Importert {0} meldinger{1}", x.imported, x.failed ? tl(", {0} feilet", x.failed) : ''); })}>{tl("Importer ViddeMail-arkiv …")}</button>
                      <button className="s-btn" disabled={!ioAccount || !!busy} onClick={() => run('pst', () => nm!.archive.importPst(ioAccount), (r) => { const x = r as { imported: number; failed: number }; return tl("Importert {0} meldinger fra Outlook{1}", x.imported, x.failed ? tl(", {0} feilet", x.failed) : ''); })}>{tl("Importer fra Outlook (.pst) …")}</button>
                      <button className="s-btn" disabled={!ioFolder || !!busy} onClick={() => run('files', () => nm!.archive.importFiles(ioFolder), (r) => { const x = r as { imported: number; failed: number }; return tl("Importert {0} meldinger{1}", x.imported, x.failed ? tl(", {0} feilet", x.failed) : ''); })}>{tl("Importer filer til mappen (.eml, .mbox, .msg) …")}</button>
                    </div>
                  </div>
                  {busy && <p className="hint"><Loader2 size={14} className="spin" /> {tl("Jobber … Fremdriften vises nederst i vinduet.")}</p>}
                </>
              )}
            </>
          )}

          {/* ---------------- Personvern ---------------- */}
          {section === 'personvern' && (
            <>
              <h1>{tl("Personvern og sikkerhet")}</h1>
              <div className="s-list" style={{ maxWidth: 680 }}>
                <div className="s-row"><CheckCircle2 size={18} className="ok-ico" /><div className="grow"><b>{tl("Skript i e-post kjører aldri")}</b><small>{tl("E-post renses og vises i en isolert ramme. Lenker åpnes i nettleseren.")}</small></div></div>
                {p.live && info && (
                  <div className="s-row">{info.secureStorage ? <CheckCircle2 size={18} className="ok-ico" /> : <AlertTriangle size={18} className="warn-ico" />}
                    <div className="grow"><b>{info.secureStorage ? tl("Passord lagres i systemets nøkkelring") : tl("Fant ingen nøkkelring på maskinen")}</b>
                      <small>{info.secureStorage ? tl("Kryptert via {0}.", info.storageBackend) : tl("Passord krypteres med en lokal nøkkel som bare din bruker kan lese. Installer GNOME-nøkkelring (gnome-keyring) for bedre beskyttelse.")}</small></div></div>
                )}
                <div className="s-row"><CheckCircle2 size={18} className="ok-ico" /><div className="grow"><b>{tl("All e-post ligger på din maskin")}</b><small>{tl("ViddeMail har ingen egen server. E-posten går direkte mellom maskinen din og e-postleverandøren.")}</small></div></div>
              </div>
            </>
          )}

          {section === 'snarveier' && (
            <>
              <h1>{tl("Hurtigtaster")}</h1>
              <table className="s-table"><tbody>{p.shortcuts.map(([k, v]) => <tr key={k}><td><kbd>{k}</kbd></td><td>{v}</td></tr>)}</tbody></table>
            </>
          )}

          {section === 'om' && (
            <div className="about">
              <img src={logo} alt="" width={96} height={96} />
              <h1>ViddeMail</h1>
              <div className="tagline">{tl("Your mail. Your way.")}</div>
              <p>{tl("Versjon")}{' '}{p.version}{p.live ? '' : tl(" · testversjon med eksempeldata")}</p>
              <p>{tl("E-post, kalender og kontakter for Linux, Windows og Mac.")}</p>
              {p.live && p.onCheckUpdate && <button className="s-btn" onClick={p.onCheckUpdate}>{tl("Se etter oppdateringer")}</button>}
            </div>
          )}
        </div>
      </section>
      {dialog && <Dialog d={dialog} onClose={() => setDialog(null)} />}
    </>
  );
}
