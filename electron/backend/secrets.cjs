// Passord og innloggingsnøkler krypteres før de lagres i databasen.
// Førstevalg: systemets nøkkelring (GNOME-nøkkelring / KWallet via Electron safeStorage).
// Reserve hvis ingen nøkkelring finnes: AES-256-GCM med en nøkkel i en fil som bare din bruker kan lese.
// Reserveløsningen beskytter mot at databasen alene lekker, men ikke mot noen med full tilgang til brukerkontoen din.
const { safeStorage, app } = require('electron');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const PREFIX_LOCAL = Buffer.from('NMLOCAL1');

function backend() {
  try { return safeStorage.getSelectedStorageBackend?.() ?? 'unknown'; } catch { return 'unknown'; }
}

function keyringOk() {
  try {
    if (!safeStorage.isEncryptionAvailable()) return false;
    const b = backend();
    return b !== 'basic_text' && b !== 'unknown';
  } catch { return false; }
}

/** true hvis en ekte nøkkelring brukes */
function isSecure() { return keyringOk(); }

let localKey = null;
function getLocalKey() {
  if (localKey) return localKey;
  const file = path.join(app.getPath('userData'), 'nokkel.bin');
  if (fs.existsSync(file)) localKey = fs.readFileSync(file);
  else {
    localKey = crypto.randomBytes(32);
    fs.writeFileSync(file, localKey, { mode: 0o600 });
  }
  return localKey;
}

function encrypt(text) {
  if (keyringOk()) return safeStorage.encryptString(String(text));
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', getLocalKey(), iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return Buffer.concat([PREFIX_LOCAL, iv, c.getAuthTag(), enc]);
}

function decrypt(buf) {
  if (!buf) return null;
  const b = Buffer.from(buf);
  if (b.subarray(0, PREFIX_LOCAL.length).equals(PREFIX_LOCAL)) {
    const iv = b.subarray(8, 20), tag = b.subarray(20, 36), data = b.subarray(36);
    const dc = crypto.createDecipheriv('aes-256-gcm', getLocalKey(), iv);
    dc.setAuthTag(tag);
    return Buffer.concat([dc.update(data), dc.final()]).toString('utf8');
  }
  return safeStorage.decryptString(b);
}

module.exports = { encrypt, decrypt, isSecure, backend };
