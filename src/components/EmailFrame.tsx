import { tl } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';

interface Props { html: string; /** «Vis alltid» i innstillingene: bilder hentes rett fra avsenderen */ eksterne?: boolean }

/**
 * Viser e-posten slik avsenderen laget den. HTML renses (ingen skript, skjemaer eller innebygde rammer) og vises i en
 * isolert ramme uten skripttilgang. Lenker åpnes i nettleseren. Eksterne bilder kommer fra bildelageret (app:, se
 * electron/backend/bilder.cjs); rammen kan ikke selv hente noe fra nettet – heller ikke skrifter eller stilark – med
 * mindre brukeren har valgt «Vis alltid».
 */
export function EmailFrame({ html, eksterne }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(200);

  const doc = useMemo(() => {
    const clean = DOMPurify.sanitize(html, {
      WHOLE_DOCUMENT: false,
      FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick'],
      ALLOW_DATA_ATTR: false,
      ADD_ATTR: ['target'],
    });
    const tmp = document.createElement('div');
    tmp.innerHTML = clean;
    tmp.querySelectorAll('a[href]').forEach((a) => a.setAttribute('target', '_blank'));
    // Skript er alltid stengt ute. Noe som hentes rett fra nettet, forteller avsenderen at e-posten er åpnet.
    const nett = eksterne ? ' https: http:' : '';
    const csp = `default-src 'none'; script-src 'none'; img-src data: blob: app:${nett}; style-src 'unsafe-inline'${nett}; font-src data:${nett};`;
    const d = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}">
<style>
  html,body{margin:0;padding:0;background:#fff;color:#1b1f2a}
  body{font:14.5px/1.55 'Inter Variable',Inter,'Segoe UI',Arial,sans-serif;padding:20px 22px;word-wrap:break-word;overflow-wrap:anywhere}
  img{max-width:100%;height:auto}
  table{max-width:100%}
  a{color:#4f46e5}
  blockquote{margin:8px 0;padding-left:12px;border-left:3px solid #d8dce6;color:#4b5466}
  pre{white-space:pre-wrap}
</style></head><body>${tmp.innerHTML}</body></html>`;
    return d;
  }, [html, eksterne]);

  useEffect(() => {
    const f = ref.current;
    if (!f) return;
    const onLoad = () => {
      const d = f.contentDocument;
      if (!d) return;
      const fit = () => setHeight(Math.max(120, d.documentElement.scrollHeight + 4));
      fit();
      d.querySelectorAll('img').forEach((img) => img.addEventListener('load', fit));
      // lenker åpnes utenfor appen (hovedprosessen sender dem til nettleseren)
      d.addEventListener('click', (e) => {
        const a = (e.target as HTMLElement).closest('a[href]') as HTMLAnchorElement | null;
        if (!a) return;
        e.preventDefault();
        const href = a.getAttribute('href') || '';
        if (/^(https?:|mailto:)/i.test(href)) window.open(href, '_blank');
      });
      new ResizeObserver(fit).observe(d.body);
    };
    f.addEventListener('load', onLoad);
    return () => f.removeEventListener('load', onLoad);
  }, [doc]);

  return (
    <div className="email-frame">
      {/* sandbox uten allow-scripts: skript i e-posten kan aldri kjøre */}
      <iframe ref={ref} title={tl("E-post")} sandbox="allow-same-origin" srcDoc={doc} style={{ height }} />
    </div>
  );
}
