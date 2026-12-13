# ViddeMail for Microsoft 365 (work and school accounts)

Personal accounts (Outlook.com / Hotmail) and most IMAP providers work right
away. **Work or school Microsoft 365 accounts** are different: the
organization decides which mail apps may connect. If your organization
requires admin approval, a user signing in will see a message that an
administrator must approve the app.

This is a Microsoft security setting, not a ViddeMail limitation. There is no
way around it from inside the app — an administrator has to allow it once.
Below are the two ways an administrator can do that.

---

## Option 1 — Approve ViddeMail for the whole organization (quickest)

ViddeMail is already registered with Microsoft. An administrator can grant
consent on behalf of the organization:

1. Open this link, replacing `{tenant}` with your organization's domain
   (for example `contoso.com`):

   ```
   https://login.microsoftonline.com/{tenant}/adminconsent?client_id=5e8dae38-2584-49ff-be58-1a910c0211b3
   ```

2. Sign in as an administrator and click **Accept**.

ViddeMail now appears under **Microsoft Entra admin center → Enterprise
applications**, and everyone in the organization can sign in from ViddeMail
without further prompts.

Without the link, the same thing: Entra admin center → Enterprise
applications → ViddeMail → **Permissions** → **Grant admin consent**.

To allow it for only some people, assign the app to specific users or groups
under **Enterprise applications → ViddeMail → Users and groups**.

---

## Option 2 — Register ViddeMail in your own tenant (most control)

If you would rather own the registration yourself, create your own app. You
then give the resulting **Client ID** to the person running ViddeMail, who
enters it under **Settings → Accounts**.

1. **Microsoft Entra admin center → App registrations → New registration.**
   - Name: `ViddeMail`
   - Supported account types: choose what fits (single tenant is fine for
     one organization).
2. **Authentication → Add a platform → Mobile and desktop applications.**
   - Add the redirect URI `http://localhost`.
   - Enable **Allow public client flows**.
3. **API permissions → Add a permission**, then grant:
   - **Office 365 Exchange Online** (delegated): `IMAP.AccessAsUser.All`,
     `SMTP.Send`, `POP.AccessAsUser.All`
   - **Microsoft Graph** (delegated): `Calendars.ReadWrite`,
     `Contacts.ReadWrite`, `offline_access`, `openid`, `email`, `profile`
   - Click **Grant admin consent**.
4. **Overview → copy the Application (client) ID** and hand it to the user.

Client IDs for desktop apps are not secret, so it is fine to share it
internally.

---

## Notes

- **IMAP/SMTP must be enabled** for the mailbox. If the organization has
  turned off IMAP, ViddeMail cannot read mail with any method; the
  administrator enables it under Exchange / Microsoft 365 admin settings.
- Approving ViddeMail for **your** organization does not affect any other
  organization. Each tenant decides for itself.
- ViddeMail never sees the user's password. Sign-in happens with OAuth 2.0
  (PKCE) in the user's own browser; the organization can revoke access at any
  time from Enterprise applications.

---

# Norsk — ViddeMail for Microsoft 365 (jobb- og skolekontoer)

Private kontoer (Outlook.com / Hotmail) og de fleste IMAP-leverandører virker
med en gang. **Jobb- eller skolekontoer i Microsoft 365** er annerledes:
organisasjonen bestemmer hvilke e-postprogram som får koble til. Krever
organisasjonen godkjenning, får brukeren beskjed om at en administrator må
godkjenne appen.

Dette er en sikkerhetsinnstilling hos Microsoft, ikke en mangel i ViddeMail.
Det finnes ingen vei utenom fra appen – en administrator må tillate det én
gang. Under er de to måtene en administrator kan gjøre det på.

## Måte 1 — Godkjenn ViddeMail for hele organisasjonen (raskest)

ViddeMail er allerede registrert hos Microsoft. En administrator kan gi
samtykke på vegne av organisasjonen:

1. Åpne lenken, og bytt ut `{tenant}` med organisasjonens domene
   (for eksempel `contoso.com`):

   ```
   https://login.microsoftonline.com/{tenant}/adminconsent?client_id=5e8dae38-2584-49ff-be58-1a910c0211b3
   ```

2. Logg inn som administrator og trykk **Godta**.

ViddeMail dukker da opp under **Microsoft Entra admin center → Enterprise
applications**, og alle i organisasjonen kan logge inn fra ViddeMail uten flere
spørsmål.

Uten lenke: Entra admin center → Enterprise applications → ViddeMail →
**Permissions** → **Grant admin consent**. For bare noen brukere: tildel
appen til valgte personer eller grupper under **Users and groups**.

## Måte 2 — Registrer ViddeMail i egen tenant (mest kontroll)

Vil IT eie registreringen selv, lager de en egen app og gir **Client ID**-en
til den som bruker ViddeMail. Den limes inn under **Innstillinger → Kontoer**.

1. **Entra admin center → App registrations → New registration.**
   - Navn: `ViddeMail`. Kontotype: det som passer (single tenant holder for
     én organisasjon).
2. **Authentication → Add a platform → Mobile and desktop applications.**
   - Legg til redirect-URI `http://localhost`.
   - Slå på **Allow public client flows**.
3. **API permissions**, og gi:
   - **Office 365 Exchange Online** (delegated): `IMAP.AccessAsUser.All`,
     `SMTP.Send`, `POP.AccessAsUser.All`
   - **Microsoft Graph** (delegated): `Calendars.ReadWrite`,
     `Contacts.ReadWrite`, `offline_access`, `openid`, `email`, `profile`
   - Trykk **Grant admin consent**.
4. **Overview → kopier Application (client) ID** og gi den til brukeren.

Client ID for skrivebordsapper er ikke hemmelig, så det er greit å dele den
internt.

## Merk

- **IMAP/SMTP må være slått på** for postkassen. Er IMAP avslått, kan ViddeMail
  ikke lese e-post med noen metode; administratoren slår det på i Exchange /
  Microsoft 365-innstillingene.
- Å godkjenne ViddeMail for **din** organisasjon påvirker ingen andre
  organisasjoner. Hver tenant bestemmer selv.
- ViddeMail ser aldri passordet. Innlogging skjer med OAuth 2.0 (PKCE) i
  brukerens egen nettleser, og organisasjonen kan når som helst trekke tilbake
  tilgangen under Enterprise applications.
