export type AccountKind = 'microsoft365' | 'outlook' | 'gmail' | 'imap';

export interface Account {
  id: string;
  name: string;
  email: string;
  kind: AccountKind;
  color: string;
  /** Gruppe kontoen hører til, f.eks. «MTN-reg» */
  group?: string | null;
  /** Navnet mottakerne ser */
  displayName?: string;
}

export type FolderRole = 'inbox' | 'drafts' | 'sent' | 'archive' | 'junk' | 'trash' | 'all' | 'custom';

export interface Folder {
  id: string;
  accountId: string;
  name: string;
  role: FolderRole;
  parentId?: string;
}

export interface Attachment {
  name: string;
  size: string;
  /** MIME-type, f.eks. application/pdf */
  type?: string;
  /** Lokal adresse til innholdet (finnes for filer du har lagt ved selv) */
  url?: string;
  /** Plassering i den opprinnelige meldingen (ekte e-post) */
  index?: number;
  /** Meldingen vedlegget hører til (ekte e-post) */
  messageId?: string;
}

export interface Person {
  name: string;
  email: string;
  /** Satt når forslaget er en kontaktgruppe: e-postadressene til medlemmene. */
  members?: string[];
}

export interface Message {
  id: string;
  accountId: string;
  folderId: string;
  from: Person;
  to: Person[];
  cc?: Person[];
  bcc?: Person[];
  subject: string;
  preview: string;
  body: string;
  date: Date;
  unread: boolean;
  flagged: boolean;
  /** Frist for oppfølging. null = flagget uten dato */
  flagDue?: Date | null;
  pinned: boolean;
  snoozedUntil?: Date | null;
  categories?: string[];
  attachments: Attachment[];
  messageId?: string | null;
  answered?: boolean;
  listUnsubscribe?: string | null;
  hasBody?: boolean;
}

export interface Category {
  id: string;
  name: string;
  color: string;
}

export interface CalendarEvent {
  id: string;
  accountId: string;
  title: string;
  start: Date;
  end: Date;
  location?: string;
  allDay?: boolean;
  calendarId?: string;
  description?: string;
  attendees?: { email: string; name: string; status?: string }[];
  organizer?: string | null;
  webLink?: string | null;
  joinUrl?: string | null;
  meetingProvider?: string | null;
  myResponse?: string | null;
}

export interface Contact {
  id: string;
  accountId: string;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  title?: string;
  notes?: string;
  provider?: 'graph' | 'carddav' | 'local';
}

export interface ContactGroup {
  id: string;
  name: string;
  color?: string | null;
  members: { email: string; name: string }[];
}

export interface Signature {
  id: string;
  name: string;
  html: string;
}

export interface Draft {
  accountId: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  html: string;
  attachments: Attachment[];
  replyToId?: string;
  inReplyTo?: string;
  references?: string;
}

export type View = 'mail' | 'calendar' | 'contacts' | 'settings';
export type Theme = 'dark' | 'light';
