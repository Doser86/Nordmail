// Broen mellom grensesnittet og motoren. Grensesnittet får bare disse funksjonene, ingen direkte tilgang til maskinen.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const call = (name) => async (...args) => {
  const r = await ipcRenderer.invoke(`nm:${name}`, ...args);
  if (!r.ok) throw new Error(r.error);
  return r.data;
};

const names = [
  'app.info', 'app.setDefaultMail', 'settings.get', 'settings.set',
  'accounts.list', 'accounts.discover', 'accounts.test', 'accounts.add', 'accounts.update', 'accounts.reorder', 'accounts.remove', 'accounts.oauth', 'oauth.ready', 'oauth.get', 'oauth.set',
  'mail.folders', 'mail.messages', 'mail.message', 'mail.body', 'mail.sync', 'mail.setFlags', 'mail.setLocal', 'mail.move', 'mail.remove', 'mail.emptyFolder',
  'folder.create', 'folder.rename', 'folder.delete', 'mail.send', 'mail.saveDraft', 'mail.respondInvite', 'mail.search', 'mail.attachment', 'mail.saveAllAttachments', 'mail.source', 'mail.unsubscribe',
  'trusted.list', 'trusted.add', 'signatures.list', 'signatures.save',
  'rules.list', 'rules.save', 'rules.remove', 'rules.run',
  'archive.exportEml', 'archive.exportMbox', 'archive.exportAccount', 'archive.importFiles', 'archive.importPst', 'archive.importAccount',
  'dav.test', 'dav.configure', 'dav.sync', 'calendar.list', 'calendar.events', 'calendar.create', 'calendar.delete', 'calendar.update', 'calendar.respond', 'calendar.connectMicrosoft', 'calendar.status', 'calendar.sync', 'calendar.setLocal', 'calendar.shares', 'calendar.share', 'calendar.unshare', 'update.check', 'update.install', 'update.skip', 'contacts.list', 'contacts.create', 'contacts.update', 'contacts.delete', 'contacts.sync', 'groups.list', 'groups.save', 'groups.remove',
];

const api = { platform: process.platform };
for (const n of names) {
  const [group, fn] = n.split('.');
  api[group] = api[group] || {};
  api[group][fn] = call(n);
}
api.on = (fn) => {
  const h = (_e, ev) => fn(ev);
  ipcRenderer.on('nm:event', h);
  return () => ipcRenderer.removeListener('nm:event', h);
};
api.setUnread = (n) => ipcRenderer.send('nm:unread', n);
api.startDrag = (file) => ipcRenderer.send('nm:drag', file);
api.pathForFile = (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } };

contextBridge.exposeInMainWorld('nordmail', api);
contextBridge.exposeInMainWorld('viddeMeny', {
  status: (s) => ipcRenderer.send('meny.status', s),
  onKommando: (cb) => ipcRenderer.on('meny', (_e, id) => cb(id)),
});
