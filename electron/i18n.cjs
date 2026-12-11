// Språk i hovedprosessen (menyer, varsler, feilmeldinger). Samme ordbok som vinduet.
const en = require('./locales/en.json');
let lang = null;
function current() {
  if (lang) return lang;
  let pref = 'auto'; let fromDb = false;
  try { pref = require('./backend/db.cjs').setting('language') || 'auto'; fromDb = true; } catch { /* databasen er ikke åpnet ennå */ }
  if (pref === 'auto') {
    let loc = 'nb';
    try { loc = require('electron').app.getLocale() || 'nb'; } catch { /* ikke i Electron */ }
    pref = /^(nb|no|nn)\b/i.test(loc) ? 'nb' : 'en';
  }
  if (fromDb) lang = pref;
  return pref;
}
const setLang = () => { lang = null; }; // leses på nytt ved neste oppslag
function tl(key, ...args) {
  const s = (current() === 'en' && en[key]) || key;
  return args.length ? s.replace(/\{(\d+)\}/g, (_, i) => String(args[+i] ?? '')) : s;
}
module.exports = { tl, setLang, current };
