// Innlogging via nettleser (OAuth 2.0 med PKCE) for Microsoft og Google.
// ViddeMail ser aldri passordet ditt; du logger inn hos Microsoft/Google, og vi får en nøkkel
// som bare gir tilgang til e-post. Nøkkelen krypteres med systemets nøkkelring.
const { tl } = require('../i18n.cjs');
const http = require('node:http');
const crypto = require('node:crypto');
const { shell, net } = require('electron');
const db = require('./db.cjs');
const secrets = require('./secrets.cjs');

const PROVIDERS = {
  microsoft: {
    auth: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
    token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    scope: 'offline_access openid email profile https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send',
    // Kalender og kontakter går via Microsoft Graph. Samtykke gis i samme innlogging, men nøkkelen hentes separat
    // (Microsoft utsteder én nøkkel per tjeneste).
    graph: 'offline_access https://graph.microsoft.com/Calendars.ReadWrite https://graph.microsoft.com/Contacts.ReadWrite https://graph.microsoft.com/User.Read',
  },
  google: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    scope: 'https://mail.google.com/ openid email profile',
  },
};

// ViddeMails egen registrering hos Microsoft og Google. Bygges inn i appen slik at brukerne bare trykker «Logg inn».
// Tom streng = ikke registrert ennå. Klient-ID for skrivebordsapper er ikke hemmelig.
const BUILT_IN = {
  microsoft: { clientId: '5e8dae38-2584-49ff-be58-1a910c0211b3' },
  google: { clientId: '', clientSecret: '' },
};

function isConfigured(provider) {
  const own = db.setting(`oauth.${provider}`) || {};
  return !!(own.clientId || BUILT_IN[provider]?.clientId);
}

function clientFor(provider) {
  const own = db.setting(`oauth.${provider}`) || {};
  const c = own.clientId ? own : BUILT_IN[provider];
  if (!c?.clientId) {
    const err = new Error(provider === 'microsoft'
      ? tl('Innlogging hos Microsoft er ikke klar i denne versjonen av ViddeMail ennå.')
      : tl('Innlogging hos Google er ikke klar i denne versjonen. Bruk et app-passord i stedet.'));
    err.code = 'NOT_CONFIGURED';
    throw err;
  }
  return c;
}

const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function postForm(url, body) {
  const r = await net.fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error_description || j.error || tl('Innlogging feilet ({0})', r.status));
  return j;
}

function decodeIdToken(t) {
  try { return JSON.parse(Buffer.from(t.split('.')[1], 'base64').toString('utf8')); } catch { return {}; }
}

/** Åpner nettleseren for innlogging og venter på svaret på en lokal port. */
function signIn(provider, loginHint, { graphOnly = false } = {}) {
  const p = graphOnly ? { ...PROVIDERS[provider], scope: PROVIDERS[provider].graph, graph: null } : PROVIDERS[provider];
  const client = clientFor(provider);
  const verifier = b64url(crypto.randomBytes(48));
  const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
  const state = b64url(crypto.randomBytes(16));

  return new Promise((resolve, reject) => {
    let port = 0;
    const extra = [];
    const handler = async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404).end(); return; }
      const page = (msg) => `<!doctype html><meta charset="utf-8"><title>ViddeMail</title><body style="font-family:sans-serif;background:#161925;color:#f1f5f9;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${msg}</h2><p>Du kan lukke denne fanen og gå tilbake til ViddeMail.</p></div>`;
      try {
        if (u.searchParams.get('state') !== state) throw new Error(tl('Ugyldig svar fra innloggingen'));
        if (u.searchParams.get('error')) throw new Error(u.searchParams.get('error_description') || u.searchParams.get('error'));
        const code = u.searchParams.get('code');
        const redirect = `http://localhost:${port}/`;
        const tok = await postForm(p.token, {
          client_id: client.clientId, ...(client.clientSecret ? { client_secret: client.clientSecret } : {}),
          grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier, scope: p.scope,
        });
        const idt = decodeIdToken(tok.id_token || '');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(tl('Innloggingen er fullført')));
        resolve({ refreshToken: tok.refresh_token, accessToken: tok.access_token, expires: Date.now() + (tok.expires_in || 3600) * 1000, email: idt.email || idt.preferred_username, name: idt.name });
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' }).end(page(tl('Innloggingen mislyktes')));
        reject(e);
      } finally {
        setTimeout(() => { server.close(); extra.forEach((x) => x.close()); }, 500);
      }
    };
    const server = http.createServer(handler);
    // «localhost» kan peke til både 127.0.0.1 og ::1, så vi lytter på begge (bare lokalt, aldri på nettverket)
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      const v6 = http.createServer(handler);
      v6.on('error', () => {});
      v6.listen(port, '::1');
      extra.push(v6);
      const redirect = `http://localhost:${port}/`;
      const q = new URLSearchParams({
        client_id: client.clientId, response_type: 'code', redirect_uri: redirect, scope: p.graph ? `${p.scope} ${p.graph.replace('offline_access ', '')}` : p.scope,
        code_challenge: challenge, code_challenge_method: 'S256', state, prompt: 'select_account',
        ...(loginHint ? { login_hint: loginHint } : {}),
        ...(provider === 'google' ? { access_type: 'offline' } : {}),
      });
      shell.openExternal(`${p.auth}?${q}`);
    });
    setTimeout(() => { server.close(); extra.forEach((x) => x.close()); reject(new Error(tl('Innloggingen ble ikke fullført innen 5 minutter'))); }, 5 * 60 * 1000);
  });
}

const cache = new Map();

/** Feil som betyr at brukeren må logge inn på nytt for å gi tillatelse (f.eks. til kalenderen). */
const needsConsent = (msg) => /AADSTS65001|AADSTS70000|consent|invalid_grant|interaction_required|AADSTS50076|AADSTS65004/i.test(String(msg));

/** Gyldig tilgangsnøkkel for en konto; fornyes automatisk. kind = 'mail' (IMAP/SMTP) eller 'graph' (kalender/kontakter). */
async function accessToken(acc, kind = 'mail') {
  const key = `${acc.id}:${kind}`;
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now() + 60000) return hit.token;
  // En konto med e-post et annet sted kan ha Microsoft 365-kalenderen koblet til i tillegg (config.msGraph)
  const ms = kind === 'graph' && acc.config.msGraph;
  const refresh = ms ? secrets.decrypt(Buffer.from(acc.config.msGraph, 'base64')) : secrets.decrypt(acc.secret);
  if (!refresh) throw new Error(tl('Du må logge inn på nytt'));
  const provider = ms ? 'microsoft' : acc.config.provider;
  const client = clientFor(provider);
  const scope = kind === 'graph' ? PROVIDERS[provider].graph : PROVIDERS[provider].scope;
  if (!scope) throw new Error(tl('Kalender støttes ikke for denne kontoen'));
  let tok;
  try {
    tok = await postForm(PROVIDERS[provider].token, {
      client_id: client.clientId, ...(client.clientSecret ? { client_secret: client.clientSecret } : {}),
      grant_type: 'refresh_token', refresh_token: refresh, scope,
    });
  } catch (e) {
    if (kind === 'graph' && needsConsent(e.message)) { const err = new Error(tl('Kalenderen trenger ny innlogging')); err.code = 'CONSENT'; throw err; }
    throw e;
  }
  if (tok.refresh_token && tok.refresh_token !== refresh) {
    if (ms) {
      const cur = JSON.parse(db.get().prepare('SELECT config FROM accounts WHERE id = ?').get(acc.id).config);
      db.get().prepare('UPDATE accounts SET config = ? WHERE id = ?').run(JSON.stringify({ ...cur, msGraph: secrets.encrypt(tok.refresh_token).toString('base64') }), acc.id);
    } else db.get().prepare('UPDATE accounts SET secret = ? WHERE id = ?').run(secrets.encrypt(tok.refresh_token), acc.id);
  }
  cache.set(key, { token: tok.access_token, expires: Date.now() + (tok.expires_in || 3600) * 1000 });
  return tok.access_token;
}
const forget = (accountId) => { for (const k of [...cache.keys()]) if (k.startsWith(accountId + ':')) cache.delete(k); };

module.exports = { signIn, accessToken, forget, PROVIDERS, isConfigured };
