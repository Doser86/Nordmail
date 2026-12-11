import type { Account, CalendarEvent, Category, Contact, Folder, Message, Signature } from '../types';

// Testdata for å vise grensesnittet. Byttes ut med ekte kontoer i neste fase.

export const accounts: Account[] = [
  { id: 'hotmail', name: 'Privat', email: 'ola@hotmail.com', kind: 'outlook', color: '#8b5cf6' },
  { id: 'jobb', name: 'Jobb', email: 'ola@firma.no', kind: 'microsoft365', color: '#3b82f6' },
  { id: 'gmail', name: 'Gmail', email: 'ola@gmail.com', kind: 'gmail', color: '#ef4444' },
  { id: 'firma', name: 'Eget firma', email: 'post@eget-firma.no', kind: 'imap', color: '#10b981' },
];

const std = (acc: string): Folder[] => [
  { id: `${acc}:inbox`, accountId: acc, name: 'Innboks', role: 'inbox' },
  { id: `${acc}:drafts`, accountId: acc, name: 'Kladd', role: 'drafts' },
  { id: `${acc}:sent`, accountId: acc, name: 'Sendte elementer', role: 'sent' },
  { id: `${acc}:archive`, accountId: acc, name: 'Arkiv', role: 'archive' },
  { id: `${acc}:junk`, accountId: acc, name: 'Søppelpost', role: 'junk' },
  { id: `${acc}:trash`, accountId: acc, name: 'Slettede elementer', role: 'trash' },
];

export const folders: Folder[] = [
  ...std('hotmail'),
  { id: 'hotmail:kvitteringer', accountId: 'hotmail', name: 'Kvitteringer', role: 'custom', parentId: 'hotmail:inbox' },
  { id: 'hotmail:ordre', accountId: 'hotmail', name: 'Ordrebekreftelser', role: 'custom', parentId: 'hotmail:inbox' },
  { id: 'hotmail:solceller', accountId: 'hotmail', name: 'Solceller', role: 'custom', parentId: 'hotmail:inbox' },
  { id: 'hotmail:billetter', accountId: 'hotmail', name: 'Billetter', role: 'custom', parentId: 'hotmail:inbox' },
  ...std('jobb'),
  { id: 'jobb:prosjekt', accountId: 'jobb', name: 'Prosjekt Bryggen', role: 'custom' },
  { id: 'jobb:ue', accountId: 'jobb', name: 'Underentreprenører', role: 'custom' },
  ...std('gmail'),
  ...std('firma'),
  { id: 'firma:kunder', accountId: 'firma', name: 'Kunder', role: 'custom' },
  { id: 'firma:leverandorer', accountId: 'firma', name: 'Leverandører', role: 'custom' },
];

const now = new Date();
const at = (daysAgo: number, h: number, m: number) => {
  const d = new Date(now);
  d.setDate(d.getDate() - daysAgo);
  d.setHours(h, m, 0, 0);
  return d;
};

const body = (...paras: string[]) => paras.map((p) => `<p>${p}</p>`).join('');

let n = 0;
const msg = (m: Omit<Message, 'id' | 'to' | 'flagged' | 'pinned' | 'attachments' | 'body'> & Partial<Message>): Message => ({
  id: `m${++n}`,
  to: [{ name: 'Ola Nordmann', email: accounts.find((a) => a.id === m.accountId)!.email }],
  flagged: false,
  pinned: false,
  attachments: [],
  body: body(m.preview),
  ...m,
});

export const messages: Message[] = [
  msg({
    accountId: 'jobb', folderId: 'jobb:inbox', pinned: true, unread: false, categories: ['prosjekt', 'viktig'],
    from: { name: 'Kari Nilsen', email: 'kari.nilsen@byggfirma.no' },
    subject: 'Byggemøte 12 – referat og oppfølgingspunkter',
    to: [{ name: 'Ola Nordmann', email: 'ola@firma.no' }, { name: 'Lars Berg', email: 'lars@berg-ror.no' }],
    cc: [{ name: 'Anne Holm', email: 'anne.holm@arkitektene.no' }, { name: 'HMS-avdelingen', email: 'hms@firma.no' }],
    preview: 'Hei alle, vedlagt referat fra dagens byggemøte. Merk særlig punkt 4 om fremdrift på tak.',
    date: at(0, 14, 12),
    attachments: [{ name: 'Referat byggemøte 12.pdf', size: '412 kB', type: 'application/pdf' }],
    body: body(
      'Hei alle,',
      'Vedlagt referat fra dagens byggemøte. Merk særlig punkt 4 om fremdrift på tak – vi må ha bekreftet ny leveransedato for takstoler innen fredag.',
      'Neste møte blir torsdag kl. 09:00 på brakkeriggen.',
      'Mvh<br>Kari Nilsen<br>Prosjektleder',
    ),
  }),
  msg({
    accountId: 'firma', folderId: 'firma:inbox', unread: true, flagged: true, flagDue: at(-1, 16, 0), categories: ['kunde'],
    from: { name: 'Erik Solberg', email: 'erik@solberg-bolig.no' },
    subject: 'Forespørsel: smarthus i nytt bolighus',
    preview: 'Hei! Vi bygger enebolig i Fredrikstad og vurderer styring av lys, varme og alarm. Kan du gi et tilbud?',
    date: at(0, 19, 2),
    body: body(
      'Hei!',
      'Vi bygger enebolig i Fredrikstad og vurderer styring av lys, varme og alarm. Huset er ca. 180 m² over to plan, og vi har varmepumpe og gulvvarme i bad.',
      'Kan du gi et tilbud, eventuelt komme på befaring neste uke?',
      'Hilsen Erik',
    ),
  }),
  msg({
    accountId: 'hotmail', folderId: 'hotmail:inbox', unread: true,
    from: { name: 'Elektroimportøren', email: 'nyhetsbrev@elektroimportoren.no' },
    subject: 'Ukens tilbud: Kabler, sikringer og smarthus',
    preview: 'Opptil 30 % på utvalgte varer frem til søndag. Gratis frakt over 1 000 kr.',
    date: at(0, 17, 14),
  }),
  msg({
    accountId: 'gmail', folderId: 'gmail:inbox', unread: true,
    from: { name: 'GitHub', email: 'noreply@github.com' },
    subject: '[nordmail] Ny issue: Støtte for delte postbokser',
    preview: 'En ny issue ble opprettet i repoet ditt. Støtte for delte postbokser i Microsoft 365.',
    date: at(0, 16, 26),
  }),
  msg({
    accountId: 'jobb', folderId: 'jobb:inbox', unread: true,
    from: { name: 'Lars Berg', email: 'lars@berg-ror.no' },
    subject: 'SV: Endringsmelding 07 – rørføring kjeller',
    preview: 'Vi har sett på endringen og priser den til 48 500 eks. mva. Se vedlagt kalkyle.',
    date: at(0, 12, 35),
    attachments: [{ name: 'EM07 kalkyle.xlsx', size: '38 kB', type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }],
  }),
  msg({
    accountId: 'hotmail', folderId: 'hotmail:inbox', unread: false,
    from: { name: 'Posten', email: 'varsel@posten.no' },
    subject: 'Pakken din er klar til henting',
    preview: 'Sendingen din kan hentes på Kiwi Sentrum. Husk legitimasjon eller hentekode.',
    date: at(0, 11, 13),
  }),
  msg({
    accountId: 'firma', folderId: 'firma:inbox', unread: false,
    from: { name: 'Sonoff / ITEAD', email: 'news@itead.cc' },
    subject: 'Nytt fra SONOFF: Gateway, bevegelsessensor og mer',
    preview: 'Se de nyeste Zigbee- og Matter-produktene våre.',
    date: at(1, 9, 40),
  }),
  msg({
    accountId: 'jobb', folderId: 'jobb:inbox', unread: false, flagged: true, flagDue: at(2, 16, 0), categories: ['prosjekt'],
    from: { name: 'Anne Holm', email: 'anne.holm@arkitektene.no' },
    subject: 'Reviderte tegninger fasade nord',
    preview: 'Hei Ola, her er reviderte tegninger etter kommentarene fra forrige uke.',
    date: at(1, 8, 21),
    attachments: [{ name: 'A-401 Fasade nord rev C.pdf', size: '2,1 MB' }, { name: 'A-402 Snitt rev B.pdf', size: '1,4 MB' }],
  }),
  msg({
    accountId: 'gmail', folderId: 'gmail:inbox', unread: false,
    from: { name: 'Google Search Console', email: 'sc-noreply@google.com' },
    subject: 'Nye årsaker til at sider ikke indekseres på nettstedet ditt',
    preview: 'Search Console har funnet en ny årsak som hindrer at sider blir indeksert.',
    date: at(2, 3, 16),
  }),
  msg({
    accountId: 'hotmail', folderId: 'hotmail:inbox', unread: false,
    from: { name: 'Fjordkraft', email: 'kundeservice@fjordkraft.no' },
    subject: 'Fakturaen din for november er klar',
    categories: ['faktura'],
    preview: 'Beløpet trekkes automatisk med AvtaleGiro på forfallsdato.',
    date: at(3, 7, 0),
  }),
  msg({
    accountId: 'firma', folderId: 'firma:inbox', unread: false,
    from: { name: 'Nina Dahl', email: 'nina@dahlfrisør.no' },
    subject: 'Takk for gravering!',
    preview: 'Skiltene ble kjempefine. Vi kommer til å bestille flere til våren.',
    date: at(5, 15, 30),
  }),
  msg({
    accountId: 'jobb', folderId: 'jobb:inbox', unread: false,
    from: { name: 'HMS-avdelingen', email: 'hms@firma.no' },
    subject: 'Påminnelse: Vernerunde uke 51',
    preview: 'Husk vernerunde på alle aktive prosjekter før juleferien.',
    date: at(8, 10, 0),
  }),
  msg({
    accountId: 'jobb', folderId: 'jobb:sent', unread: false,
    from: { name: 'Ola Nordmann', email: 'ola@firma.no' },
    to: [{ name: 'Lars Berg', email: 'lars@berg-ror.no' }],
    subject: 'Endringsmelding 07 – rørføring kjeller',
    preview: 'Hei Lars, vi trenger pris på omlegging av rørføring i kjeller, se vedlagt skisse.',
    date: at(2, 9, 12),
  }),
];

export const categories: Category[] = [
  { id: 'viktig', name: 'Viktig', color: '#ef4444' },
  { id: 'kunde', name: 'Kunde', color: '#10b981' },
  { id: 'faktura', name: 'Faktura', color: '#f59e0b' },
  { id: 'prosjekt', name: 'Prosjekt', color: '#3b82f6' },
  { id: 'privat', name: 'Privat', color: '#a855f7' },
];

export const signatures: Signature[] = [
  { id: 'jobb', name: 'Jobb', html: 'Mvh<br><b>Ola Nordmann</b><br>Prosjektleder' },
  { id: 'firma', name: 'Eget firma', html: 'Mvh<br><b>Ola Nordmann</b><br>Eget firma<br>eget-firma.no' },
  { id: 'kort', name: 'Kort', html: 'Mvh Ola' },
];

const ev = (id: string, accountId: string, title: string, day: number, sh: number, sm: number, eh: number, em: number, location?: string): CalendarEvent => {
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const s = new Date(monday); s.setDate(monday.getDate() + day); s.setHours(sh, sm, 0, 0);
  const e = new Date(monday); e.setDate(monday.getDate() + day); e.setHours(eh, em, 0, 0);
  return { id, accountId, title, start: s, end: e, location };
};

export const events: CalendarEvent[] = [
  ev('e1', 'jobb', 'Byggemøte 13', 3, 9, 0, 10, 30, 'Brakkerigg'),
  ev('e2', 'jobb', 'Befaring tak', 1, 13, 0, 14, 0, 'Prosjekt Bryggen'),
  ev('e3', 'firma', 'Befaring smarthus – Solberg', 2, 16, 0, 17, 0, 'Fredrikstad'),
  ev('e4', 'hotmail', 'Tannlege', 0, 8, 0, 8, 45),
  ev('e5', 'jobb', 'Vernerunde', 4, 10, 0, 12, 0),
  ev('e6', 'gmail', 'Trening', 1, 18, 0, 19, 30, 'Treningssenteret'),
  ev('e7', 'gmail', 'Trening', 3, 18, 0, 19, 30, 'Treningssenteret'),
];

export const contacts: Contact[] = [
  { id: 'c1', accountId: 'jobb', name: 'Anne Holm', email: 'anne.holm@arkitektene.no', phone: '+47 922 11 334', company: 'Arkitektene AS', title: 'Arkitekt MNAL' },
  { id: 'c2', accountId: 'firma', name: 'Erik Solberg', email: 'erik@solberg-bolig.no', phone: '+47 411 22 900' },
  { id: 'c3', accountId: 'jobb', name: 'Kari Nilsen', email: 'kari.nilsen@byggfirma.no', phone: '+47 958 40 112', company: 'Byggfirma AS', title: 'Prosjektleder' },
  { id: 'c4', accountId: 'jobb', name: 'Lars Berg', email: 'lars@berg-ror.no', phone: '+47 900 55 123', company: 'Berg Rør AS', title: 'Daglig leder' },
  { id: 'c5', accountId: 'firma', name: 'Nina Dahl', email: 'nina@dahlfrisør.no', company: 'Dahl Frisør' },
];
