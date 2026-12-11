import { tl } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import {
  Bold, ImagePlus, Italic, Link2, List, ListOrdered, Paperclip, RemoveFormatting, Send, Trash2, Underline, X, FileText, Upload,
} from 'lucide-react';
import type { Account, Attachment, Draft, Message, Person, Signature } from '../types';
import { formatSize, fullTime, imageToDataUrl } from '../util';
import { RecipientInput } from './RecipientInput';
import { Dialog, type DialogState } from './Dialog';

export type ComposeMode = 'new' | 'reply' | 'replyAll' | 'forward';

interface Props {
  mode: ComposeMode;
  source: Message | null;
  prefillTo?: string;
  /** Gjenåpnet kladd, f.eks. etter «Angre sending» */
  draft?: Draft;
  accounts: Account[];
  defaultAccountId: string;
  signatures: Signature[];
  people: Person[];
  sigDefaults?: Record<string, string>;
  onClose: () => void;
  onSend: (draft: Draft) => void;
  onPreview: (atts: Attachment[], index: number) => void;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export function Compose({ mode, source, prefillTo, draft, accounts, defaultAccountId, signatures, people, sigDefaults, onClose, onSend, onPreview }: Props) {
  const defaultSigFor = (accountId: string) => sigDefaults?.[accountId] ?? (sigDefaults ? signatures[0]?.id ?? '' : accountId === 'jobb' ? 'jobb' : accountId === 'firma' ? 'firma' : 'kort');
  const myEmail = (id: string) => accounts.find((a) => a.id === id)?.email.toLowerCase();
  const [accountId, setAccountId] = useState(draft?.accountId ?? source?.accountId ?? defaultAccountId);
  const [to, setTo] = useState(() => {
    if (draft) return draft.to;
    if (!source || mode === 'forward' || mode === 'new') return prefillTo ?? '';
    if (mode === 'replyAll') return [source.from, ...source.to].filter((t) => t.email.toLowerCase() !== myEmail(source.accountId)).map((t) => t.email).join(', ');
    return source.from.email;
  });
  const [cc, setCc] = useState(() => {
    if (draft) return draft.cc;
    if (!source || mode !== 'replyAll') return '';
    return (source.cc ?? []).filter((c) => c.email.toLowerCase() !== myEmail(source.accountId)).map((c) => c.email).join(', ');
  });
  const [bcc, setBcc] = useState(draft?.bcc ?? '');
  const [showCc, setShowCc] = useState(() => cc !== '');
  const [showBcc, setShowBcc] = useState(() => bcc !== '');
  const [subject, setSubject] = useState(() => {
    if (draft) return draft.subject;
    if (!source || mode === 'new') return '';
    return (mode === 'forward' ? 'VS: ' : 'SV: ') + source.subject.replace(/^(SV|VS|RE|FW|FWD):\s*/i, '');
  });
  const [attachments, setAttachments] = useState<Attachment[]>(() => draft?.attachments ?? (mode === 'forward' && source ? source.attachments : []));
  const [sigId, setSigId] = useState(draft ? '__keep' : defaultSigFor(accountId));
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLInputElement>(null);
  const ccRef = useRef<HTMLInputElement>(null);
  const bccRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const savedRange = useRef<Range | null>(null);
  const dragDepth = useRef(0);

  useEffect(() => {
    if (mode === 'reply' || mode === 'replyAll') {
      const el = bodyRef.current;
      el?.focus();
      // markøren øverst, over signaturen
      if (el?.firstChild) { const r = document.createRange(); r.setStart(el.firstChild, 0); r.collapse(true); const s = getSelection(); s?.removeAllRanges(); s?.addRange(r); }
    } else toRef.current?.focus();
  }, [mode]);

  const sig = sigId === '__keep' ? undefined : signatures.find((s) => s.id === sigId);
  const firstSig = useRef(true);

  // Bytt signatur i teksten når konto eller valg endres
  useEffect(() => {
    if (firstSig.current) { firstSig.current = false; return; }
    const el = bodyRef.current?.querySelector('.c-sig');
    if (el) el.innerHTML = sig?.html ?? '';
  }, [sig]);

  const addFiles = (files: FileList | File[]) => {
    const list = Array.from(files).map<Attachment>((f) => ({ name: f.name, size: formatSize(f.size), type: f.type, url: URL.createObjectURL(f) }));
    if (list.length) setAttachments((a) => [...a, ...list]);
  };

  const addrs = (v: string) => v.split(/[,;]/).map((x) => x.trim()).filter(Boolean);

  const newText = () => {
    // Kun teksten du har skrevet selv: uten signatur og sitert melding
    const clone = bodyRef.current?.cloneNode(true) as HTMLElement | undefined;
    clone?.querySelectorAll('.c-sig, .c-quote').forEach((n) => n.remove());
    return clone?.innerText ?? '';
  };

  const doSend = () => {
    const replying = !draft && source && (mode === 'reply' || mode === 'replyAll');
    onSend({
      accountId, to, cc, bcc, subject, html: bodyRef.current?.innerHTML ?? '', attachments,
      ...(draft ? { replyToId: draft.replyToId, inReplyTo: draft.inReplyTo, references: draft.references } : {}),
      ...(replying ? { replyToId: source!.id, inReplyTo: source!.messageId ?? undefined, references: source!.messageId ?? undefined } : {}),
    });
  };

  const send = () => {
    const all = [...addrs(to), ...addrs(cc), ...addrs(bcc)];
    if (all.length === 0) { setError(tl("Legg til minst én mottaker i Til, Kopi eller Blindkopi.")); toRef.current?.focus(); return; }
    const bad = all.filter((a) => !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(a.replace(/^.*<(.+)>$/, '$1')));
    if (bad.length) { setError(tl("Ugyldig adresse: {0}", bad.join(', '))); return; }
    const text = newText();
    if (attachments.length === 0 && /(^|[^\p{L}])(vedlagt|vedlegg|vedlegger|vedlegget|attached|attachment)([^\p{L}]|$)/iu.test(text + ' ' + subject)) {
      setDialog({
        title: tl("Glemte du vedlegget?"),
        message: tl("Du nevner et vedlegg, men ingen fil er lagt ved."),
        confirmLabel: tl("Send likevel"),
        altLabel: tl("Legg ved fil"),
        onConfirm: doSend,
        onAlt: () => fileRef.current?.click(),
      });
      return;
    }
    if (!subject.trim()) {
      setDialog({ title: tl("Send uten emne?"), message: tl("Meldingen har ikke noe emne."), confirmLabel: tl("Send uten emne"), onConfirm: doSend });
      return;
    }
    doSend();
  };

  const cmd = (c: string, v?: string) => { bodyRef.current?.focus(); document.execCommand(c, false, v); };
  const insertImages = async (files: File[]) => {
    for (const f of files) {
      const { src, width } = await imageToDataUrl(f, 1200);
      bodyRef.current?.focus();
      if (savedRange.current) { const s = getSelection(); s?.removeAllRanges(); s?.addRange(savedRange.current); }
      document.execCommand('insertHTML', false, `<img src="${src}" alt="" style="width:${Math.min(width, 600)}px;max-width:100%;height:auto">`);
    }
  };
  const addLink = () => {
    const sel = getSelection();
    const range = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    setDialog({
      title: tl("Sett inn lenke"), input: 'https://', placeholder: tl("https://"), confirmLabel: tl("Sett inn"),
      onConfirm: (url) => {
        bodyRef.current?.focus();
        if (range) { const s = getSelection(); s?.removeAllRanges(); s?.addRange(range); }
        if (range && !range.collapsed) document.execCommand('createLink', false, url);
        else document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url)}</a>`);
      },
    });
  };

  const onPasteBody = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files);
    if (!files.length) return;
    e.preventDefault();
    const sel = getSelection();
    savedRange.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    const other = files.filter((f) => !f.type.startsWith('image/'));
    if (imgs.length) insertImages(imgs);
    if (other.length) addFiles(other);
  };
  const openCc = () => { setShowCc(true); setTimeout(() => ccRef.current?.focus()); };
  const openBcc = () => { setShowBcc(true); setTimeout(() => bccRef.current?.focus()); };

  const discard = () => {
    const dirty = newText().trim() || attachments.length > (mode === 'forward' ? source?.attachments.length ?? 0 : 0);
    if (!dirty) return onClose();
    setDialog({ title: tl("Forkaste meldingen?"), message: tl("Det du har skrevet, blir ikke lagret."), confirmLabel: tl("Forkast"), danger: true, onConfirm: onClose });
  };

  return (
    <div className="compose-backdrop" onMouseDown={(e) => e.target === e.currentTarget && discard()}>
      <div
        className={`compose ${dragging ? 'dragging' : ''}`}
        onKeyDown={(e) => {
          if (dialog) return;
          if (e.key === 'Escape') { e.stopPropagation(); discard(); }
          else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); send(); }
          else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); openCc(); }
          else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); openBcc(); }
          else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); addLink(); }
        }}
        onDragEnter={(e) => { if (e.dataTransfer.types.includes('Files')) { dragDepth.current++; setDragging(true); } }}
        onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDragging(false); }}
        onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault(); dragDepth.current = 0; setDragging(false); addFiles(e.dataTransfer.files);
        }}
      >
        <div className="compose-head">
          <b>{draft ? tl("Kladd") : mode === 'new' ? tl("Ny e-post") : mode === 'forward' ? tl("Videresend") : tl("Svar")}</b>
          <button className="icon-btn" title={tl("Lukk (Esc)")} onClick={discard}><X size={18} /></button>
        </div>
        <div className="c-field">
          <label>{tl("Fra")}</label>
          <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setSigId(defaultSigFor(e.target.value)); }}>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name} – {a.email}</option>)}
          </select>
        </div>
        <div className="c-field">
          <label>{tl("Til")}</label>
          <RecipientInput ref={toRef} value={to} onChange={(v) => { setTo(v); setError(''); }} people={people} placeholder={tl("Navn eller e-postadresse")} />
          <span className="cc-toggles">
            {!showCc && <button onClick={openCc} title={tl("Ctrl+Shift+C")}>{tl("Kopi")}</button>}
            {!showBcc && <button onClick={openBcc} title={tl("Ctrl+Shift+B")}>{tl("Blindkopi")}</button>}
          </span>
        </div>
        {showCc && (
          <div className="c-field"><label>{tl("Kopi")}</label>
            <RecipientInput ref={ccRef} value={cc} onChange={(v) => { setCc(v); setError(''); }} people={people} placeholder={tl("Mottakere som får kopi")} />
          </div>
        )}
        {showBcc && (
          <div className="c-field"><label title={tl("Mottakerne ser ikke hverandre")}>{tl("Blindkopi")}</label>
            <RecipientInput ref={bccRef} value={bcc} onChange={(v) => { setBcc(v); setError(''); }} people={people} placeholder={tl("Skjult for de andre mottakerne")} />
          </div>
        )}
        <div className="c-field"><label>{tl("Emne")}</label><input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder={tl("Legg til et emne")} /></div>

        <div className="fmt-bar">
          <button title={tl("Fet (Ctrl+B)")} onMouseDown={(e) => { e.preventDefault(); cmd('bold'); }}><Bold size={16} /></button>
          <button title={tl("Kursiv (Ctrl+I)")} onMouseDown={(e) => { e.preventDefault(); cmd('italic'); }}><Italic size={16} /></button>
          <button title={tl("Understrek (Ctrl+U)")} onMouseDown={(e) => { e.preventDefault(); cmd('underline'); }}><Underline size={16} /></button>
          <span className="bar-sep" />
          <button title={tl("Punktliste")} onMouseDown={(e) => { e.preventDefault(); cmd('insertUnorderedList'); }}><List size={16} /></button>
          <button title={tl("Nummerert liste")} onMouseDown={(e) => { e.preventDefault(); cmd('insertOrderedList'); }}><ListOrdered size={16} /></button>
          <button title={tl("Lenke (Ctrl+K)")} onMouseDown={(e) => { e.preventDefault(); addLink(); }}><Link2 size={16} /></button>
          <button title={tl("Sett inn bilde i teksten")} onMouseDown={(e) => {
            e.preventDefault();
            const sel = getSelection();
            savedRange.current = sel && sel.rangeCount && bodyRef.current?.contains(sel.anchorNode) ? sel.getRangeAt(0).cloneRange() : null;
            imgRef.current?.click();
          }}><ImagePlus size={16} /></button>
          <input ref={imgRef} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) insertImages(Array.from(e.target.files)); e.target.value = ''; }} />
          <span className="bar-sep" />
          <button title={tl("Fjern formatering")} onMouseDown={(e) => { e.preventDefault(); cmd('removeFormat'); }}><RemoveFormatting size={16} /></button>
        </div>

        {draft ? (
          <div className="c-body" ref={bodyRef} contentEditable suppressContentEditableWarning spellCheck
            onPaste={(e) => onPasteBody(e)}
            dangerouslySetInnerHTML={{ __html: draft.html }} />
        ) : (
        <div
          className="c-body" ref={bodyRef} contentEditable suppressContentEditableWarning spellCheck
          onPaste={(e) => onPasteBody(e)}
        >
          <div><br /></div>
          <div className="c-sig" dangerouslySetInnerHTML={{ __html: sig?.html ?? '' }} />
          {source && mode !== 'new' && (
            <div className="c-quote">
              <div style={{ fontSize: 13, marginBottom: 8 }}>
                <b>{tl("Fra:")}</b> {source.from.name} &lt;{source.from.email}&gt;<br />
                <b>{tl("Sendt:")}</b> {fullTime(source.date)}<br />
                <b>{tl("Til:")}</b> {source.to.map((t) => t.name).join('; ')}<br />
                {source.cc && source.cc.length > 0 && (<><b>{tl("Kopi:")}</b> {source.cc.map((t) => t.name).join('; ')}<br /></>)}
                <b>{tl("Emne:")}</b> {source.subject}
              </div>
              <div dangerouslySetInnerHTML={{ __html: source.body }} />
            </div>
          )}
        </div>
        )}

        {attachments.length > 0 && (
          <div className="c-atts">
            {attachments.map((a, i) => (
              <div className="att small" key={`${a.name}${i}`} onDoubleClick={() => onPreview(attachments, i)} title={tl("Dobbeltklikk for forhåndsvisning")}>
                <FileText size={16} />
                <div>{a.name}<small>{a.size}</small></div>
                <button className="mini" title={tl("Fjern")} onClick={() => setAttachments((x) => x.filter((_, j) => j !== i))}><X size={14} /></button>
              </div>
            ))}
          </div>
        )}
        {error && <div className="c-error">{error}</div>}
        <div className="compose-foot">
          <button className="tb-btn tb-primary" onClick={send} title={tl("Send (Ctrl+Enter)")}><Send size={16} /> {tl("Send")}</button>
          <button className="tb-btn" onClick={() => fileRef.current?.click()}><Paperclip size={16} /> {tl("Legg ved")}</button>
          <input ref={fileRef} type="file" multiple hidden onChange={(e) => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }} />
          <span className="grow" />
          <label style={{ color: 'var(--text-3)', fontSize: 13 }}>{tl("Signatur")}</label>
          <select className="sig-select" value={sigId} onChange={(e) => setSigId(e.target.value)}>
            {sigId === '__keep' && <option value="__keep">{tl("Som før")}</option>}
            {signatures.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            <option value="">{tl("Ingen")}</option>
          </select>
          <button className="icon-btn" title={tl("Forkast")} onClick={discard}><Trash2 size={17} /></button>
        </div>

        {dragging && <div className="drop-overlay"><Upload size={34} /><b>{tl("Slipp filene for å legge dem ved")}</b></div>}
      </div>
      {dialog && <Dialog d={dialog} onClose={() => setDialog(null)} />}
    </div>
  );
}
