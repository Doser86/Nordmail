// Kontoer: automatisk oppsett ut fra e-postadressen, legge til, endre og fjerne.
const { tl } = require('../i18n.cjs');
const { net } = require('electron');
const db = require('./db.cjs');
const secrets = require('./secrets.cjs');
const mail = require('./mail.cjs');

const COLORS = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#14b8a6', '#6366f1'];

// Kjente leverandører. Microsoft krever innlogging via nettleser (OAuth); vanlig passord er slått av hos dem.
const PRESETS = {
  'gmail.com': 'gmail', 'googlemail.com': 'gmail',
  'outlook.com': 'microsoft', 'hotmail.com': 'microsoft', 'hotmail.no': 'microsoft', 'live.com': 'microsoft', 'live.no': 'microsoft', 'msn.com': 'microsoft',
};
const KNOWN = {
  gmail: { kind: 'gmail', serverSavesSent: true, imap: { host: 'imap.gmail.com', port: 993, secure: true }, smtp: { host: 'smtp.gmail.com', port: 465, secure: true } },
  microsoft: { kind: 'outlook', serverSavesSent: true, imap: { host: 'outlook.office365.com', port: 993, secure: true }, smtp: { host: 'smtp-mail.outlook.com', port: 587, secure: false, starttls: true } },
  microsoft365: { kind: 'microsoft365', serverSavesSent: true, imap: { host: 'outlook.office365.com', port: 993, secure: true }, smtp: { host: 'smtp.office365.com', port: 587, secure: false, starttls: true } },
};

// Kjente e-postverter, gjenkjent på MX-posten til domenet (eget domene hos en leverandør).
const MX_HOSTS = [
  { re: /\.mail\.protection\.outlook\.com$|\.outlook\.com$/i, provider: 'microsoft365' },
  { re: /(^|\.)(google|googlemail)\.com$/i, provider: 'gmail' },
  { re: /domeneshop\.no$/i, imap: 'imap.domeneshop.no', smtp: 'smtp.domeneshop.no' },
  { re: /(^|\.)one\.com$|mailpod/i, imap: 'imap.one.com', smtp: 'send.one.com' },
  { re: /zoho\.(com|eu)$/i, imap: 'imap.zoho.eu', smtp: 'smtp.zoho.eu' },
  { re: /messagingengine\.com$/i, imap: 'imap.fastmail.com', smtp: 'smtp.fastmail.com' },
  { re: /icloud\.com$/i, imap: 'imap.mail.me.com', smtp: 'smtp.mail.me.com' },
  { re: /secureserver\.net$/i, imap: 'imap.secureserver.net', smtp: 'smtpout.secureserver.net' },
];

const dns = require('node:dns').promises;
const tcp = require('node:net');
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
async function mxOf(domain) {
  try { return ((await withTimeout(dns.resolveMx(domain), 5000)) || []).sort((a, b) => a.priority - b.priority).map((m) => m.exchange.toLowerCase()); } catch { return []; }
}
async function srvOf(name) {
  try { const r = (await withTimeout(dns.resolveSrv(name), 5000)) || []; return r.filter((x) => x.name && x.name !== '.').sort((a, b) => a.priority - b.priority)[0] || null; } catch { return null; }
}
/** Svarer det en server på host:port? (kort TCP-test, ingen innlogging) */
function reachable(host, port, ms = 4000) {
  return new Promise((resolve) => {
    const s = tcp.connect({ host, port });
    const done = (ok) => { s.destroy(); resolve(ok); };
    s.setTimeout(ms, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}
async function firstReachable(cands) {
  const res = await Promise.all(cands.map(async (c) => ((await reachable(c.host, c.port)) ? c : null)));
  return res.find(Boolean) || null;
}

function xmlServer(xml, tag, type) {
  const re = new RegExp(`<${tag}[^>]*type="${type}"[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = xml.match(re);
  if (!m) return null;
  const g = (t) => (m[1].match(new RegExp(`<${t}>([^<]*)</${t}>`, 'i')) || [])[1];
  const socket = (g('socketType') || '').toUpperCase();
  return { host: g('hostname'), port: Number(g('port')), secure: socket === 'SSL', starttls: socket === 'STARTTLS', username: g('username') };
}

async function fetchText(url) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const r = await net.fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    return r.ok ? await r.text() : null;
  } catch { return null; }
}

/** Finn serveroppsett for en e-postadresse. */
async function discover(email) {
  const domain = String(email).split('@')[1]?.toLowerCase();
  if (!domain) throw new Error(tl('Ugyldig e-postadresse'));
  const preset = PRESETS[domain];
  if (preset) return { source: 'kjent', provider: preset, ...KNOWN[preset], auth: preset === 'microsoft' || (preset === 'gmail' && require('./oauth.cjs').isConfigured('google')) ? 'oauth' : 'password' };
  const urls = [
    `https://autoconfig.${domain}/mail/config-v1.1.xml?emailaddress=${encodeURIComponent(email)}`,
    `https://${domain}/.well-known/autoconfig/mail/config-v1.1.xml`,
    `https://autoconfig.thunderbird.net/v1.1/${domain}`,
  ];
  for (const u of urls) {
    const xml = await fetchText(u);
    if (!xml || !/clientConfig/i.test(xml)) continue;
    const imap = xmlServer(xml, 'incomingServer', 'imap');
    const smtp = xmlServer(xml, 'outgoingServer', 'smtp');
    if (imap && smtp) {
      const user = (s) => (s.username === '%EMAILLOCALPART%' ? email.split('@')[0] : email);
      if (/office365|outlook/i.test(imap.host)) return { source: 'autoconfig', provider: 'microsoft', ...KNOWN.microsoft365, auth: 'oauth' };
      if (/gmail|google/i.test(imap.host)) return { source: 'autoconfig', provider: 'gmail', ...KNOWN.gmail, auth: 'password' };
      return {
        source: 'autoconfig', provider: 'imap', kind: 'imap', auth: 'password',
        imap: { host: imap.host, port: imap.port, secure: imap.secure, user: user(imap) },
        smtp: { host: smtp.host, port: smtp.port, secure: smtp.secure, starttls: smtp.starttls, user: user(smtp) },
      };
    }
  }
  // MX-posten forteller hvem som faktisk tar imot e-posten for domenet
  const mx = await mxOf(domain);
  for (const m of mx) {
    const hit = MX_HOSTS.find((h) => h.re.test(m));
    if (!hit) continue;
    if (hit.provider === 'microsoft365') return { source: 'mx', mx: m, provider: 'microsoft', ...KNOWN.microsoft365, auth: 'oauth' };
    if (hit.provider === 'gmail') return { source: 'mx', mx: m, provider: 'gmail', ...KNOWN.gmail, auth: require('./oauth.cjs').isConfigured('google') ? 'oauth' : 'password' };
    return {
      source: 'mx', mx: m, provider: 'imap', kind: 'imap', auth: 'password',
      imap: { host: hit.imap, port: 993, secure: true, user: email },
      smtp: { host: hit.smtp, port: 465, secure: true, user: email },
    };
  }
  // DNS-oppslag etter standard (RFC 6186): _imaps._tcp og _submission._tcp
  const [si, ss] = await Promise.all([srvOf(`_imaps._tcp.${domain}`), srvOf(`_submission._tcp.${domain}`)]);
  if (si && ss) {
    return {
      source: 'srv', provider: 'imap', kind: 'imap', auth: 'password',
      imap: { host: si.name, port: si.port, secure: true, user: email },
      smtp: { host: ss.name, port: ss.port, secure: ss.port === 465, starttls: ss.port !== 465, user: email },
    };
  }
  // Prøv vanlige navn, og bruk bare servere som faktisk svarer
  const hosts = [`imap.${domain}`, `mail.${domain}`, ...mx.slice(0, 1)];
  const imap = await firstReachable(hosts.flatMap((h) => [{ host: h, port: 993 }]));
  const smtpHosts = [`smtp.${domain}`, `mail.${domain}`, `send.${domain}`, ...mx.slice(0, 1)];
  const smtp = await firstReachable(smtpHosts.flatMap((h) => [{ host: h, port: 465 }, { host: h, port: 587 }]));
  return {
    source: imap && smtp ? 'testet' : 'gjetning', mx: mx[0] || null, provider: 'imap', kind: 'imap', auth: 'password',
    imap: { host: imap?.host || `imap.${domain}`, port: 993, secure: true, user: email },
    smtp: smtp ? { host: smtp.host, port: smtp.port, secure: smtp.port === 465, starttls: smtp.port !== 465, user: email }
      : { host: `smtp.${domain}`, port: 587, secure: false, starttls: true, user: email },
  };
}

function toDTO(a) {
  const c = JSON.parse(a.config);
  return {
    id: a.id, name: a.name, email: a.email, kind: a.kind, color: a.color, auth: c.auth, group: a.grp || null, displayName: c.displayName || a.name,
    imap: c.imap, smtp: c.smtp, lastSync: a.last_sync, lastError: a.last_error, needsLogin: c.auth === 'oauth' && !a.secret, msCalendar: !!c.msGraph,
  };
}

function list() {
  return db.get().prepare('SELECT * FROM accounts ORDER BY sort, created').all().map(toDTO);
}

async function add({ name, email, kind, config, password, skipTest }) {
  if (!skipTest && config.auth !== 'oauth') {
    const t = await mail.testConfig(email, config, password);
    if (t.imap !== 'ok' || t.smtp !== 'ok') return { ok: false, test: t };
  }
  const d = db.get();
  const n = d.prepare('SELECT COUNT(*) AS n FROM accounts').get().n;
  const id = `a${Date.now().toString(36)}`;
  const secret = password ? secrets.encrypt(password) : null;
  d.prepare('INSERT INTO accounts(id, name, email, kind, color, config, secret, sort, created) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(id, name || email, email, kind || 'imap', COLORS[n % COLORS.length], JSON.stringify(config), secret, n, Date.now());
  return { ok: true, id };
}

function update(id, p) {
  const d = db.get();
  const a = d.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
  if (!a) throw new Error(tl('Kontoen finnes ikke'));
  if (p.name !== undefined) d.prepare('UPDATE accounts SET name = ? WHERE id = ?').run(p.name, id);
  if (p.color !== undefined) d.prepare('UPDATE accounts SET color = ? WHERE id = ?').run(p.color, id);
  if (p.group !== undefined) d.prepare('UPDATE accounts SET grp = ? WHERE id = ?').run(p.group || null, id);
  if (p.displayName !== undefined) {
    const cur = JSON.parse(d.prepare('SELECT config FROM accounts WHERE id = ?').get(id).config);
    d.prepare('UPDATE accounts SET config = ? WHERE id = ?').run(JSON.stringify({ ...cur, displayName: p.displayName || undefined }), id);
  }
  if (p.config) d.prepare('UPDATE accounts SET config = ? WHERE id = ?').run(JSON.stringify({ ...JSON.parse(a.config), ...p.config }), id);
  if (p.password) d.prepare('UPDATE accounts SET secret = ? WHERE id = ?').run(secrets.encrypt(p.password), id);
}

async function remove(id) {
  await mail.closeAll();
  const d = db.get();
  db.unindexWhere('m.account_id = ?', id);
  d.prepare('DELETE FROM accounts WHERE id = ?').run(id);
}

/** Ny rekkefølge i sidepanelet: ids i ønsket rekkefølge. */
function reorder(ids) {
  db.tx((d) => { ids.forEach((id, i) => d.prepare('UPDATE accounts SET sort = ? WHERE id = ?').run(i, id)); });
  return true;
}

module.exports = { discover, list, add, update, remove, reorder, PRESETS };
