// Forbindelsen til motoren i skrivebordsappen. I nettleserens forhåndsvisning finnes den ikke,
// og da brukes testdata.
import type { Account, Contact, ContactGroup, Folder, Message, Signature } from './types';

export interface AccountInfo extends Account {
  auth?: 'password' | 'oauth';
  imap?: ServerCfg;
  smtp?: ServerCfg;
  lastSync?: number | null;
  lastError?: string | null;
  needsLogin?: boolean;
  msCalendar?: boolean;
}
export interface ServerCfg { host: string; port: number; secure: boolean; starttls?: boolean; user?: string; allowInvalidCert?: boolean }
export interface Discovery { source: string; provider: 'gmail' | 'microsoft' | 'imap'; kind: Account['kind']; auth: 'password' | 'oauth'; imap: ServerCfg; smtp: ServerCfg; serverSavesSent?: boolean; mx?: string | null }
export interface Rule {
  id?: string;
  accountId?: string | null;
  name: string;
  enabled: boolean;
  matchAll: boolean;
  conditions: { field: 'from' | 'to' | 'subject' | 'body' | 'any' | 'hasAttachment'; op: 'contains' | 'notContains' | 'equals' | 'startsWith' | 'endsWith'; value: string }[];
  actions: { type: 'move' | 'markRead' | 'flag' | 'pin' | 'category' | 'delete'; value?: string }[];
  stop: boolean;
}
export interface Attendee { email: string; name: string; status?: string }
export interface LiveEvent { id: string; calendarId: string; accountId: string; title: string; start: number; end: number; allDay: number; location?: string; description?: string; attendees?: Attendee[]; organizer?: string | null; webLink?: string | null; joinUrl?: string | null; meetingProvider?: string | null; myResponse?: string | null }
export interface LiveCalendar { id: string; accountId: string; name: string; color: string; provider?: 'graph' | 'caldav'; canEdit?: boolean; canShare?: boolean; isDefault?: boolean; visible: boolean; owner?: string | null; meetingProviders?: string[] }
export interface NewEvent { title: string; start: number; end: number; allDay?: boolean; location?: string; description?: string; attendees?: { email: string; name: string }[]; meeting?: { type: 'teams' | 'jitsi' | 'link'; url?: string } }
export interface Invite {
  method: string; uid: string; sequence: number; title: string; start: number | null; end: number | null; allDay: boolean; location: string; description: string; recurring: boolean;
  organizer: { email: string; name: string } | null; attendees: Attendee[]; join: { provider: string; url: string } | null;
}
export interface CalendarShare { id: string; email: string; name: string; role: string }
export interface NmEvent { type: string; [k: string]: unknown }

type Fn<A extends unknown[] = unknown[], R = unknown> = (...a: A) => Promise<R>;

export interface ViddeMailApi {
  platform: string;
  app: { info: Fn<[], { version: string; secureStorage: boolean; storageBackend: string; mailto: boolean }>; setDefaultMail: Fn<[boolean], boolean> };
  settings: { get: Fn<[string], unknown>; set: Fn<[string, unknown], boolean> };
  accounts: {
    list: Fn<[], AccountInfo[]>; discover: Fn<[string], Discovery>; test: Fn<[string, unknown, string], { imap: string; smtp: string }>;
    add: Fn<[unknown], { ok: boolean; id?: string; test?: { imap: string; smtp: string } }>; update: Fn<[string, unknown], void>; reorder: Fn<[string[]], boolean>; remove: Fn<[string], boolean>;
    oauth: Fn<[string, string, string?], { ok: boolean; id?: string }>;
  };
  update: {
    check: Fn<[boolean?], import('./components/UpdateBanner').UpdateInfo | null>;
    install: Fn<[], { upToDate?: boolean; opened?: string; file?: string; how?: 'opened' | 'folder' | 'appimage' }>;
    skip: Fn<[string], boolean>;
  };
  oauth: { ready: Fn<[], { microsoft: boolean; google: boolean }>; get: Fn<[], { microsoft: { clientId?: string }; google: { clientId?: string; clientSecret?: string } }>; set: Fn<[string, unknown], boolean> };
  mail: {
    folders: Fn<[], Folder[]>; messages: Fn<[], RawMessage[]>; message: Fn<[string], RawMessage | null>;
    body: Fn<[string, boolean?], { html: string; text: string; message: RawMessage; invite?: Invite | null; inviteResponse?: string | null; blokkert?: number; eksterne?: boolean }>; sync: Fn<[string?], unknown>;
    respondInvite: Fn<[string, 'accepted' | 'tentative' | 'declined', string?], { via: 'graph' | 'email'; added: boolean }>;
    setFlags: Fn<[string[], { seen?: boolean; flagged?: boolean }], void>; setLocal: Fn<[string[], Record<string, unknown>], void>;
    move: Fn<[string[], string], Record<string, string>>; remove: Fn<[string[]], void>; emptyFolder: Fn<[string], void>;
    send: Fn<[string, unknown], boolean>; saveDraft: Fn<[string, unknown], unknown>; search: Fn<[string], string[]>;
    attachment: Fn<[string, number, 'preview' | 'save' | 'open'], { url?: string; file?: string; name?: string; type?: string; saved?: string } | null>;
    saveAllAttachments: Fn<[string], { saved: number; dir: string } | null>; source: Fn<[string], string>; unsubscribe: Fn<[string], unknown>;
  };
  folder: { create: Fn<[string, string, string?], string>; rename: Fn<[string, string], void>; delete: Fn<[string], void> };
  trusted: { list: Fn<[], string[]>; add: Fn<[string], boolean> };
  signatures: { list: Fn<[], Signature[]>; save: Fn<[Signature[]], boolean> };
  rules: { list: Fn<[], Rule[]>; save: Fn<[Rule], string>; remove: Fn<[string], void>; run: Fn<[string, string?], number> };
  archive: {
    exportEml: Fn<[string[]], { count: number; dir: string } | null>; exportMbox: Fn<[string], { count: number; file: string } | null>;
    exportAccount: Fn<[string, string?], { messages: number; folders: number; file: string } | null>;
    importFiles: Fn<[string], { imported: number; failed: number } | null>; importPst: Fn<[string], { imported: number; failed: number } | null>;
    importAccount: Fn<[string], { imported: number; failed: number; folders: number } | null>;
  };
  dav: { test: Fn<[string, string, string], { caldav: number | string; carddav: number | string }>; configure: Fn<[string, { url: string; user: string; password?: string }], boolean>; sync: Fn<[string], boolean> };
  calendar: {
    list: Fn<[], LiveCalendar[]>; events: Fn<[], LiveEvent[]>; create: Fn<[string, NewEvent], string>; delete: Fn<[string], void>; update: Fn<[string, NewEvent], boolean>; respond: Fn<[string, 'accepted' | 'tentative' | 'declined'], boolean>; connectMicrosoft: Fn<[string], boolean>;
    status: Fn<[], { id: string; status: string | null }[]>; sync: Fn<[string?], boolean>; setLocal: Fn<[string, { visible?: boolean; color?: string | null }], boolean>;
    shares: Fn<[string], CalendarShare[]>; share: Fn<[string, string, string], CalendarShare[]>; unshare: Fn<[string, string], CalendarShare[]>;
  };
  contacts: { list: Fn<[], Contact[]>; create: Fn<[string | null, Partial<Contact>], boolean>; update: Fn<[string, Partial<Contact>], boolean>; delete: Fn<[string], boolean>; sync: Fn<[], boolean> };
  groups: { list: Fn<[], ContactGroup[]>; save: Fn<[Partial<ContactGroup>], string>; remove: Fn<[string], boolean> };
  on: (fn: (e: NmEvent) => void) => () => void;
  setUnread: (n: number) => void;
  startDrag?: (file: string) => void;
}

export interface RawMessage extends Omit<Message, 'date' | 'flagDue' | 'snoozedUntil' | 'body'> {
  date: number;
  flagDue: number | null;
  snoozedUntil: number | null;
  messageId?: string | null;
  replyTo?: { name: string; email: string }[];
  answered?: boolean;
  hasBody?: boolean;
  listUnsubscribe?: string | null;
}

export const nm: ViddeMailApi | undefined = (window as unknown as { nordmail?: ViddeMailApi }).nordmail;

export function toMessage(r: RawMessage): Message {
  return {
    ...r,
    body: '',
    date: new Date(r.date),
    flagDue: r.flagDue ? new Date(r.flagDue) : r.flagged ? null : undefined,
    snoozedUntil: r.snoozedUntil ? new Date(r.snoozedUntil) : null,
    attachments: r.attachments.map((a) => ({ ...a, messageId: r.id })),
  };
}
