<p align="center">
  <img src="build/icons/256x256.png" width="96" alt="ViddeMail">
</p>

<h1 align="center">ViddeMail</h1>
<p align="center"><b>Your mail. Your way.</b><br>A modern email, calendar and contacts app for Linux, Windows and Mac.</p>

<p align="center">
  <a href="https://github.com/Doser86/ViddeMail/releases/download/v0.9.8/ViddeMail-Setup-0.9.8.exe"><img src="https://img.shields.io/badge/Windows-Last%20ned%20.exe-6366f1?style=for-the-badge&logo=windows&logoColor=white" alt="Last ned for Windows"></a>
  <a href="https://github.com/Doser86/ViddeMail/releases/download/v0.9.8/ViddeMail-0.9.8-mac.dmg"><img src="https://img.shields.io/badge/Mac-Last%20ned%20.dmg-8b5cf6?style=for-the-badge&logo=apple&logoColor=white" alt="Last ned for Mac"></a>
  <a href="https://github.com/Doser86/ViddeMail/releases/download/v0.9.8/ViddeMail_0.9.8_amd64.deb"><img src="https://img.shields.io/badge/Linux-Last%20ned%20.deb-6366f1?style=for-the-badge&logo=linux&logoColor=white" alt="Last ned for Linux (.deb)"></a>
  <a href="https://github.com/Doser86/ViddeMail/releases/download/v0.9.8/ViddeMail-0.9.8.AppImage"><img src="https://img.shields.io/badge/Linux-AppImage-8b5cf6?style=for-the-badge&logo=linux&logoColor=white" alt="Last ned AppImage"></a>
</p>
<p align="center"><sub>Versjon 0.9.8 · <a href="https://github.com/Doser86/ViddeMail/releases">Alle versjoner</a> · <a href="#install">Installering</a> · <a href="#norsk">Norsk</a></sub></p>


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
- Images in email are shown with protection: they are fetched through an image proxy, so the sender never sees your IP address or when you opened the email, and tracking pixels are removed. You choose in Settings: protected (default), ask first, or always load directly. Junk mail never loads images by itself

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


## Privacy and security

- ViddeMail has no server of its own. Your mail goes directly between your computer and your email provider.
- Passwords and sign-in tokens are encrypted with the system keyring (GNOME Keyring / KWallet).
- Email is sanitized and shown in an isolated frame. Scripts in emails never run.
- External images are fetched through an image proxy (`bilder.mtn-reg.no`, a Cloudflare Worker – source in `tools/bildeproxy/`) and cached on your computer. The proxy only passes images and sends no cookies. Tracking pixels and tracking parameters in links are removed.
- Microsoft sign-in uses OAuth 2.0 with PKCE in your own browser. ViddeMail never sees your Microsoft password.

## Install

Download the latest `.deb` or `.AppImage` from **[Releases](https://github.com/Doser86/ViddeMail/releases/latest)**.

**Ubuntu, Zorin OS, Linux Mint, Debian, Pop!_OS**

```bash
cd ~/Downloads
sudo apt install ./ViddeMail_*_amd64.deb
```

**Other distributions (AppImage)**

```bash
chmod +x ViddeMail-*.AppImage
./ViddeMail-*.AppImage
```

## Build from source

Requires Node.js 22 or newer.

```bash
git clone https://github.com/Doser86/ViddeMail.git
cd ViddeMail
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
git tag v0.9.8
git push origin v0.9.8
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

**ViddeMail** er et moderne e-post-, kalender- og kontaktprogram for Linux, Windows og Mac.

- Microsoft 365, Outlook.com/Hotmail, Gmail og alle IMAP-kontoer, med automatisk oppsett
  - Jobb-Microsoft 365: IT må kanskje godkjenne appen én gang — se [Microsoft 365 for administratorer](docs/MICROSOFT-365-ADMIN.md)
- Felles innboks, kontogrupper, regler, flagg med frist, utsettelse, signaturer med logo, rask søk
- Kalender med dag, uke og måned, Microsoft-kalendere og CalDAV, invitasjoner og deling
- Teams- og Jitsi-møter, «Bli med»-knapp, svar på invitasjoner rett fra innboksen
- Bilder i e-post vises beskyttet: de hentes via en bildeproxy, så avsenderen ikke ser IP-adressen din eller når du åpnet e-posten, og sporingspiksler fjernes. Du velger selv i Innstillinger (beskyttet, spør først eller alltid direkte)
- Norsk og engelsk, mørkt og lyst tema, bakgrunner

**Installere på Zorin / Ubuntu:** last ned `.deb` fra [Releases](https://github.com/Doser86/ViddeMail/releases/latest) og kjør

```bash
cd ~/Nedlastinger
sudo apt install ./ViddeMail_*_amd64.deb
```
