import { tl } from '../i18n';
import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FileText, X } from 'lucide-react';
import type { Attachment } from '../types';

interface Props {
  attachments: Attachment[];
  index: number;
  onClose: () => void;
}

const kind = (a: Attachment): 'image' | 'pdf' | 'text' | 'video' | 'audio' | 'other' => {
  const t = a.type ?? '';
  const n = a.name.toLowerCase();
  if (t.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(n)) return 'image';
  if (t === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('audio/')) return 'audio';
  if (t.startsWith('text/') || /\.(txt|csv|md|log|json|xml|ya?ml|ini|conf)$/.test(n)) return 'text';
  return 'other';
};

/** Forhåndsvisning av vedlegg i appen, med blaing mellom flere vedlegg. */
export function AttachmentPreview({ attachments, index, onClose }: Props) {
  const [i, setI] = useState(index);
  const [text, setText] = useState<string | null>(null);
  const a = attachments[i];
  const k = kind(a);

  useEffect(() => {
    setText(null);
    if (k === 'text' && a.url) fetch(a.url).then((r) => r.text()).then((t) => setText(t.slice(0, 200000))).catch(() => setText(tl("Kunne ikke lese filen.")));
  }, [a, k]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      if (e.key === 'ArrowRight') setI((x) => Math.min(attachments.length - 1, x + 1));
      if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [attachments.length, onClose]);

  return (
    <div className="preview-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="preview">
        <div className="preview-head">
          <FileText size={18} />
          <b>{a.name}</b>
          <span className="muted">{a.size}{attachments.length > 1 ? tl(" · {0} av {1}", i + 1, attachments.length) : ''}</span>
          <span style={{ flex: 1 }} />
          {a.url && <a className="icon-btn" href={a.url} download={a.name} title={tl("Lagre")}><Download size={18} /></a>}
          <button className="icon-btn" onClick={onClose} title={tl("Lukk (Esc)")}><X size={18} /></button>
        </div>
        <div className="preview-body">
          {attachments.length > 1 && i > 0 && <button className="pv-nav left" onClick={() => setI(i - 1)}><ChevronLeft size={22} /></button>}
          {!a.url && (
            <div className="empty"><div>
              <FileText size={48} strokeWidth={1.2} />
              <div style={{ color: 'var(--text-2)', marginTop: 6 }}>{tl("Dette er et testvedlegg uten innhold.")}</div>
              <div style={{ fontSize: 13 }}>{tl("Forhåndsvisning virker for filer du legger ved selv, og for ekte e-post fra fase 2.")}</div>
            </div></div>
          )}
          {a.url && k === 'image' && <img src={a.url} alt={a.name} />}
          {a.url && k === 'pdf' && <iframe src={a.url} title={a.name} />}
          {a.url && k === 'video' && <video src={a.url} controls />}
          {a.url && k === 'audio' && <audio src={a.url} controls />}
          {a.url && k === 'text' && <pre>{text ?? tl("Laster …")}</pre>}
          {a.url && k === 'other' && (
            <div className="empty"><div>
              <FileText size={48} strokeWidth={1.2} />
              <div style={{ color: 'var(--text-2)', marginTop: 6 }}>{tl("Denne filtypen kan ikke forhåndsvises ennå.")}</div>
              <div style={{ fontSize: 13 }}>{tl("Word, Excel og PowerPoint kommer via LibreOffice/OnlyOffice. Bruk Lagre for å åpne den.")}</div>
            </div></div>
          )}
          {attachments.length > 1 && i < attachments.length - 1 && <button className="pv-nav right" onClick={() => setI(i + 1)}><ChevronRight size={22} /></button>}
        </div>
      </div>
    </div>
  );
}
