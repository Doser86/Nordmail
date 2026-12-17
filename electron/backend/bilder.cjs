'use strict';
// Eksterne bilder i e-post, vist uten at avsenderen får vite når e-posten åpnes eller hvem som åpnet den:
//  - bildene hentes når e-posten lastes ned (forhandsHent), ikke når den åpnes, og legges i et lager på disken;
//  - de hentes via ViddeMails bildeproxy (Cloudflare), så avsenderen ser proxyens adresse og ikke din. Svarer ikke
//    proxyen, hentes bildet direkte – fortsatt uten informasjonskapsler, henvisning eller sporingsdeler i adressen;
//  - sporingspiksler (1×1, skjulte bilder og kjente sporingstjenester) fjernes helt.
// Visningen får bildene fra lageret via app://nordmail/__bilde/<adressen i base64url>.
const { app } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PROXY = 'https://bilder.mtn-reg.no/b';
const MAKS_BYTE = 15 * 1024 * 1024;
const MAKS_PER_EPOST = 80;
const SAMTIDIG = 3;
const LAGER = () => path.join(app.getPath('userData'), 'bildelager');

const SPORINGSTJENESTE = /(^|\.)(mailtrack\.io|getnotify\.com|bananatag\.com|yesware\.com|emltrk\.com|mailstat\.us|sidekickopen\d*\.com|t\.sidekickopen|track\.hubspot\.com|pixel\.wp\.com|open\.convertkit-mail\d*\.com|tracking\.[^.]+\.[a-z]+|trk\.[^.]+\.[a-z]+|mltrk\.io|mailfoogae\.appspot\.com|ct\.sendgrid\.net)$/i;
const SPORINGSSTI = /\/(track\/open|wf\/open|open\.(php|aspx|gif)|o\.gif|pixel(\.gif|\.png)?|beacon|e\/o\/|tr\/op|trk\/open|email\/open)(\/|\?|$)/i;
const SPORINGSPARAMETRE = /^(utm_[a-z]+|mc_[a-z]+|_hsenc|_hsmi|hsCtaTracking|fbclid|gclid|mkt_tok|vero_id|oly_enc_id|oly_anon_id|__s|ss_[a-z]+)$/i;

const b64url = (s) => Buffer.from(s, 'utf8').toString('base64url');
const fraB64url = (s) => Buffer.from(s, 'base64url').toString('utf8');
const nokkel = (url) => crypto.createHash('sha256').update(url).digest('hex');
const ekstern = (u) => /^https?:\/\//i.test(u);

/** Adressen uten sporingsparametre, eller null hvis den ikke er en gyldig http(s)-adresse. */
function renAdresse(u) {
  try {
    const x = new URL(u.replace(/&amp;/g, '&'));
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return null;
    for (const k of [...x.searchParams.keys()]) if (SPORINGSPARAMETRE.test(k)) x.searchParams.delete(k);
    return x.toString();
  } catch { return null; }
}

function erSporer(tag, url) {
  let x; try { x = new URL(url); } catch { return true; }
  if (SPORINGSTJENESTE.test(x.hostname) || SPORINGSSTI.test(x.pathname)) return true;
  const attr = (n) => (new RegExp(`\\b${n}\\s*=\\s*["']?\\s*(\\d+)`, 'i').exec(tag) || [])[1];
  const w = attr('width'), h = attr('height');
  if ((w != null && Number(w) <= 2) || (h != null && Number(h) <= 2)) return true;
  const stil = (/\bstyle\s*=\s*"([^"]*)"/i.exec(tag) || /\bstyle\s*=\s*'([^']*)'/i.exec(tag) || [])[1] || '';
  if (/display\s*:\s*none|visibility\s*:\s*hidden|(?:^|;)\s*(?:width|height)\s*:\s*[0-2](?:px)?\s*(?:;|$)|opacity\s*:\s*0(?:\.0*)?\s*(?:;|$)/i.test(stil)) return true;
  return false;
}

/** Alle eksterne bildeadresser i e-posten som skal vises (sporingspiksler tatt bort). */
function bildeAdresser(html) {
  const ut = new Set();
  for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
    const src = (/\bsrc\s*=\s*"([^"]*)"/i.exec(m[0]) || /\bsrc\s*=\s*'([^']*)'/i.exec(m[0]) || [])[1];
    if (!src || !ekstern(src)) continue;
    const u = renAdresse(src); if (u && !erSporer(m[0], u)) ut.add(u);
  }
  for (const m of html.matchAll(/url\(\s*["']?(https?:[^"')\s]+)["']?\s*\)/gi)) { const u = renAdresse(m[1]); if (u && !erSporer('', u)) ut.add(u); }
  for (const m of html.matchAll(/\bbackground\s*=\s*["'](https?:[^"']+)["']/gi)) { const u = renAdresse(m[1]); if (u && !erSporer('', u)) ut.add(u); }
  return [...ut].slice(0, MAKS_PER_EPOST);
}

/**
 * Skriver om e-posten til å vise bildene fra lageret. modus: 'beskyttet' (standard) eller 'spor' (vises ikke før
 * brukeren ber om det). Svarer { html, blokkert } der blokkert er antallet bilder som venter på «Vis bilder».
 */
function skrivOm(html, modus) {
  let blokkert = 0;
  const lokal = (u) => `app://nordmail/__bilde/${b64url(u)}`;
  const bytt = (u) => { if (modus === 'spor') { blokkert++; return ''; } return lokal(u); };
  let ut = html.replace(/<img\b[^>]*>/gi, (tag) => {
    const src = (/\bsrc\s*=\s*"([^"]*)"/i.exec(tag) || /\bsrc\s*=\s*'([^']*)'/i.exec(tag) || [])[1];
    if (!src || !ekstern(src)) return tag;
    const u = renAdresse(src);
    if (!u || erSporer(tag, u)) return '';
    const ny = bytt(u);
    return tag.replace(/\s(srcset|data-src)\s*=\s*("[^"]*"|'[^']*')/gi, '').replace(/\bsrc\s*=\s*("[^"]*"|'[^']*')/i, `src="${ny}"`);
  });
  ut = ut.replace(/url\(\s*["']?(https?:[^"')\s]+)["']?\s*\)/gi, (_m, u0) => { const u = renAdresse(u0); return u && !erSporer('', u) ? `url(${bytt(u)})` : 'none'; }); // uten anførselstegn: url() står ofte inne i style="…"
  ut = ut.replace(/\bbackground\s*=\s*["'](https?:[^"']+)["']/gi, (_m, u0) => { const u = renAdresse(u0); return u && !erSporer('', u) ? `background="${bytt(u)}"` : ''; });
  return { html: ut, blokkert };
}

const underveis = new Map();
async function lesSvar(r) {
  const type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (!r.ok || !type.startsWith('image/')) throw new Error(`ikke et bilde (${r.status})`);
  const lengde = Number(r.headers.get('content-length') || 0);
  if (lengde > MAKS_BYTE) throw new Error('for stort');
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAKS_BYTE) throw new Error('for stort');
  return { type, buf };
}

/** Henter bildet til lageret (via proxyen, ellers direkte). Svarer { fil, type } eller null. */
function hent(url) {
  const k = nokkel(url); const fil = path.join(LAGER(), k); const om = `${fil}.json`;
  try { if (fs.existsSync(fil)) return Promise.resolve({ fil, type: JSON.parse(fs.readFileSync(om, 'utf8')).type }); } catch { /* hentes på nytt */ }
  if (underveis.has(k)) return underveis.get(k);
  const p = (async () => {
    const hode = { 'User-Agent': 'Mozilla/5.0 (ViddeMail)', Accept: 'image/*' };
    let svar = null;
    try { svar = await lesSvar(await fetch(`${PROXY}?u=${encodeURIComponent(url)}`, { headers: hode, redirect: 'follow', signal: AbortSignal.timeout(20000) })); }
    catch { try { svar = await lesSvar(await fetch(url, { headers: hode, redirect: 'follow', signal: AbortSignal.timeout(20000) })); } catch { svar = null; } }
    if (!svar) return null;
    fs.mkdirSync(LAGER(), { recursive: true });
    fs.writeFileSync(`${fil}.tmp`, svar.buf); fs.renameSync(`${fil}.tmp`, fil);
    fs.writeFileSync(om, JSON.stringify({ type: svar.type, url, hentet: Date.now() }));
    return { fil, type: svar.type };
  })().finally(() => underveis.delete(k));
  underveis.set(k, p);
  return p;
}

const ko = []; let aktive = 0;
function neste() {
  while (aktive < SAMTIDIG && ko.length) { const u = ko.shift(); aktive++; hent(u).catch(() => null).finally(() => { aktive--; neste(); }); }
}
/** Legger bildene i e-posten i kø for henting nå, mens e-posten lastes ned – ikke først når den åpnes. */
function forhandsHent(html) { if (!html) return; for (const u of bildeAdresser(html)) ko.push(u); neste(); }

/** Svar for app://nordmail/__bilde/… */
async function svarPa(pathname) {
  let url; try { url = renAdresse(fraB64url(decodeURIComponent(pathname.slice('/__bilde/'.length)))); } catch { url = null; }
  if (!url) return new Response('', { status: 400 });
  const r = await hent(url).catch(() => null);
  if (!r) return new Response('', { status: 404 });
  return new Response(fs.readFileSync(r.fil), { headers: { 'Content-Type': r.type, 'Cache-Control': 'private, max-age=86400' } });
}

/** Rydder lageret: bilder som ikke er brukt på 60 dager, og de eldste når lageret passerer 1 GB. */
function rydd() {
  try {
    const dir = LAGER(); if (!fs.existsSync(dir)) return;
    const filer = fs.readdirSync(dir).filter((f) => !f.endsWith('.json') && !f.endsWith('.tmp')).map((f) => { const st = fs.statSync(path.join(dir, f)); return { f, t: st.atimeMs || st.mtimeMs, s: st.size }; });
    filer.sort((a, b) => b.t - a.t); let sum = 0; const grense = Date.now() - 60 * 864e5;
    for (const x of filer) { sum += x.s; if (x.t < grense || sum > 1024 ** 3) for (const e of ['', '.json']) fs.rmSync(path.join(dir, x.f + e), { force: true }); }
  } catch { /* prøves ved neste oppstart */ }
}

module.exports = { skrivOm, forhandsHent, svarPa, rydd, bildeAdresser, erSporer, renAdresse };
