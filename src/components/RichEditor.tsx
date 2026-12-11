import { tl } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Bold, ImagePlus, Italic, Link2, Underline, RemoveFormatting } from 'lucide-react';
import { imageToDataUrl } from '../util';

interface Props {
  html: string;
  onChange: (html: string) => void;
  /** Største bredde på bilder som settes inn */
  maxImageWidth?: number;
  minHeight?: number;
}

/** Enkel tekstredigering med formatering og bilder (brukes for signaturer). */
export function RichEditor({ html, onChange, maxImageWidth = 400, minHeight = 140 }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [imgW, setImgW] = useState(0);
  const saved = useRef<Range | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');

  useEffect(() => { if (ref.current && ref.current.innerHTML !== html) ref.current.innerHTML = html; }, [html]);

  const emit = () => onChange(ref.current?.innerHTML ?? '');
  const keepSel = () => { const s = getSelection(); if (s && s.rangeCount && ref.current?.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange(); };
  const restoreSel = () => {
    ref.current?.focus();
    const s = getSelection();
    if (saved.current && s) { s.removeAllRanges(); s.addRange(saved.current); }
  };
  const cmd = (c: string, v?: string) => { restoreSel(); document.execCommand(c, false, v); emit(); };

  const insertImages = async (files: File[]) => {
    for (const f of files.filter((x) => x.type.startsWith('image/'))) {
      const { src, width } = await imageToDataUrl(f, maxImageWidth);
      restoreSel();
      document.execCommand('insertHTML', false, `<img src="${src}" alt="" style="width:${Math.min(width, 200)}px;max-width:100%;height:auto">`);
    }
    emit();
  };

  return (
    <div className="rich">
      <div className="fmt-bar">
        <button type="button" title={tl("Fet")} onMouseDown={(e) => { e.preventDefault(); cmd('bold'); }}><Bold size={16} /></button>
        <button type="button" title={tl("Kursiv")} onMouseDown={(e) => { e.preventDefault(); cmd('italic'); }}><Italic size={16} /></button>
        <button type="button" title={tl("Understrek")} onMouseDown={(e) => { e.preventDefault(); cmd('underline'); }}><Underline size={16} /></button>
        <button type="button" title={tl("Lenke")} onMouseDown={(e) => { e.preventDefault(); keepSel(); setLinkOpen(true); }}><Link2 size={16} /></button>
        <span className="bar-sep" />
        <button type="button" className="txt" title={tl("Sett inn bilde eller logo")} onMouseDown={(e) => { e.preventDefault(); keepSel(); fileRef.current?.click(); }}><ImagePlus size={16} /> {tl("Bilde")}</button>
        <span className="bar-sep" />
        <button type="button" title={tl("Fjern formatering")} onMouseDown={(e) => { e.preventDefault(); cmd('removeFormat'); }}><RemoveFormatting size={16} /></button>
        <input ref={fileRef} type="file" accept="image/*" hidden multiple onChange={(e) => { if (e.target.files) insertImages(Array.from(e.target.files)); e.target.value = ''; }} />
      </div>
      {linkOpen && (
        <form className="img-ctrl" onSubmit={(e) => {
          e.preventDefault();
          setLinkOpen(false);
          const url = linkUrl.trim();
          setLinkUrl('https://');
          if (!url || url === 'https://') return;
          restoreSel();
          const sel = getSelection();
          if (sel && !sel.isCollapsed) document.execCommand('createLink', false, url);
          else document.execCommand('insertHTML', false, `<a href="${url.replace(/"/g, '&quot;')}">${url.replace(/</g, '&lt;')}</a>`);
          emit();
        }}>
          <span>{tl("Lenke")}</span>
          <input className="s-input" autoFocus value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} style={{ maxWidth: 360 }} />
          <button className="s-btn primary">{tl("Sett inn")}</button>
          <button type="button" className="s-btn" onClick={() => setLinkOpen(false)}>{tl("Avbryt")}</button>
        </form>
      )}
      <div
        ref={ref}
        className="s-input s-editor"
        style={{ minHeight }}
        contentEditable
        suppressContentEditableWarning
        onInput={emit}
        onBlur={() => { keepSel(); emit(); }}
        onKeyUp={keepSel}
        onMouseUp={keepSel}
        onClick={(e) => {
          const t = e.target as HTMLElement;
          if (t.tagName === 'IMG') { setImg(t as HTMLImageElement); setImgW((t as HTMLImageElement).width); } else setImg(null);
        }}
        onPaste={(e) => {
          const files = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith('image/'));
          if (files.length) { e.preventDefault(); keepSel(); insertImages(files); }
        }}
        onDrop={(e) => {
          const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
          if (files.length) { e.preventDefault(); keepSel(); insertImages(files); }
        }}
      />
      {img && ref.current?.contains(img) && (
        <div className="img-ctrl">
          <span>{tl("Bildebredde")}</span>
          <input type="range" min={24} max={maxImageWidth} value={imgW} onChange={(e) => { const w = Number(e.target.value); setImgW(w); img.style.width = `${w}px`; img.style.height = 'auto'; emit(); }} />
          <span className="muted">{imgW} px</span>
          <button type="button" className="link-btn" onClick={() => { img.remove(); setImg(null); emit(); }}>{tl("Fjern bildet")}</button>
        </div>
      )}
    </div>
  );
}

