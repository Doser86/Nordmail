<p align="center">
  <img src="build/icons/256x256.png" width="96" alt="Nordmail">
</p>

<h1 align="center">Nordmail</h1>
<p align="center"><b>Your mail. Your way.</b><br>A modern email, calendar and contacts app for Linux, Windows and Mac.</p>

<p align="center">
  <a href="https://github.com/Doser86/Nordmail/releases/download/v0.8.2/Nordmail-Setup-0.8.2.exe"><img src="https://img.shields.io/badge/Windows-Last%20ned%20.exe-6366f1?style=for-the-badge&logo=windows&logoColor=white" alt="Last ned for Windows"></a>
  <a href="https://github.com/Doser86/Nordmail/releases/download/v0.8.2/Nordmail-0.8.2-mac.dmg"><img src="https://img.shields.io/badge/Mac-Last%20ned%20.dmg-8b5cf6?style=for-the-badge&logo=apple&logoColor=white" alt="Last ned for Mac"></a>
  <a href="https://github.com/Doser86/Nordmail/releases/download/v0.8.2/nordmail_0.8.2_amd64.deb"><img src="https://img.shields.io/badge/Linux-Last%20ned%20.deb-6366f1?style=for-the-badge&logo=linux&logoColor=white" alt="Last ned for Linux (.deb)"></a>
  <a href="https://github.com/Doser86/Nordmail/releases/download/v0.8.2/Nordmail-0.8.2.AppImage"><img src="https://img.shields.io/badge/Linux-AppImage-8b5cf6?style=for-the-badge&logo=linux&logoColor=white" alt="Last ned AppImage"></a>
</p>
<p align="center"><sub>Versjon 0.8.2 · <a href="https://github.com/Doser86/Nordmail/releases">Alle versjoner</a> · <a href="#install">Installering</a> · <a href="#norsk">Norsk</a></sub></p>

![Nordmail](docs/screenshots/mail.png)

## Features

**Mail**
- Microsoft 365, Outlook.com / Hotmail (sign in through the browser), Gmail (app password) and any IMAP/SMTP account
  - Work/school Microsoft 365: your IT may need to approve the app once — see [Microsoft 365 for administrators](docs/MICROSOFT-365-ADMIN.md)
- Finds server settings automatically (known providers, MX/SRV records, autoconfig)
- Three-pane layout, unified inbox, account groups with a shared inbox, drag to reorder accounts
- Fast full-text search with operators (`from:`, `to:`, `subject:`, `has:attachment`, `is:unread`, `is:flagged`)
- Flags with due dates, snooze, pin, categories, rules, undo for every action
- Signatures with images and logos, templates, Cc/Bcc, inline images, attachment previews, drag and drop in and out
- Import and export: whole accounts (encrypted login optional), mbox, eml, Outlook .pst and .msg

**Calendar**
- Day, week and month views, mini calendar, calendars with colors you can show or hide
- Microsoft calendars through Microsoft Graph, CalDAV (Nextcloud, Fastmail, iCloud …), found automatically where possible
- Invite attendees, share Microsoft calendars (view / edit / free-busy)
- Video meetings: Teams (created by Microsoft), Jitsi (free, no account) or a pasted Meet/Zoom/Webex link
- Invitations in your inbox show up as a card with **Join**, **Accept**, **Tentative** and **Decline**

**Everything else**
- Norwegian and English (follows your system language)
- Dark and light theme, backgrounds (snowy mountain peaks by default, or your own image)
- Desktop notifications, tray icon, default mail app (`mailto:`)

![Calendar](docs/screenshots/calendar.png)
![Invitation](docs/screenshots/invitation.png)

## Privacy and security

- Nordmail has no server of its own. Your mail goes directly between your computer and your email provider.
- Passwords and sign-in tokens are encrypted with the system keyring (GNOME Keyring / KWallet).
- Email is sanitized and shown in an isolated frame. Scripts in emails never run.
- Microsoft sign-in uses OAuth 2.0 with PKCE in your own browser. Nordmail never sees your Microsoft password.

## Install

Download the latest `.deb` or `.AppImage` from **[Releases](https://github.com/Doser86/Nordmail/releases/latest)**.

**Ubuntu, Zorin OS, Linux Mint, Debian, Pop!_OS**

```bash
cd ~/Downloads
sudo apt install ./nordmail_*_amd64.deb
```

**Other distributions (AppImage)**

```bash
chmod +x Nordmail-*.AppImage
./Nordmail-*.AppImage
```

## Build from source

Requires Node.js 22 or newer.

```bash
git clone https://github.com/Doser86/Nordmail.git
cd Nordmail
npm install
npm run app        # build and start the desktop app
npm run dist       # .deb and .AppImage in release/
```

Development with live reload:

```bash
npm run dev        # terminal 1
npm run app:dev    # terminal 2
```

### Releases

Push a version tag and GitHub Actions builds the `.deb` and `.AppImage` and attaches them to a release:

```bash
git tag v0.8.2
git push origin v0.8.2
```

### Translations

The app is written in Norwegian (source language). Other languages are a single dictionary file:
`electron/locales/en.json` maps each Norwegian text to its translation. Add a new file and register it in `src/i18n.ts` and `electron/i18n.cjs`.

### Project layout

| Path | What |
|---|---|
| `electron/main.cjs` | Desktop shell, window, tray, IPC |
| `electron/backend/` | Mail engine (IMAP/SMTP), accounts, OAuth, calendar (Graph/CalDAV), rules, import/export |
| `src/` | User interface (React + TypeScript) |
| `electron/locales/` | Translations |
| `build/` | Icons and scripts that generate the logo and backgrounds |

## License

[MIT](LICENSE)

---

## Norsk

**Nordmail** er et moderne e-post-, kalender- og kontaktprogram for Linux.

- Microsoft 365, Outlook.com/Hotmail, Gmail og alle IMAP-kontoer, med automatisk oppsett
  - Jobb-Microsoft 365: IT må kanskje godkjenne appen én gang — se [Microsoft 365 for administratorer](docs/MICROSOFT-365-ADMIN.md)
- Felles innboks, kontogrupper, regler, flagg med frist, utsettelse, signaturer med logo, rask søk
- Kalender med dag, uke og måned, Microsoft-kalendere og CalDAV, invitasjoner og deling
- Teams- og Jitsi-møter, «Bli med»-knapp, svar på invitasjoner rett fra innboksen
- Norsk og engelsk, mørkt og lyst tema, bakgrunner

**Installere på Zorin / Ubuntu:** last ned `.deb` fra [Releases](https://github.com/Doser86/Nordmail/releases/latest) og kjør

```bash
cd ~/Nedlastinger
sudo apt install ./nordmail_*_amd64.deb
```
