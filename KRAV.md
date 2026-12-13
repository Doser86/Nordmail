# ViddeMail – krav og plan

*Your mail. Your way.* Denne listen er fasit for hva ViddeMail skal kunne. Hvert punkt har en status:

- ✅ **Ferdig**: fungerer i appen
- 🎨 **Kun grensesnitt**: synlig i appen, men med testdata eller uten funksjon bak
- 🧪 **Bygget, ikke testet**: koden finnes, men er ikke prøvd mot ekte tjeneste
- ⬜ **Ikke startet**

---

## 1. Kontoer

| Krav | Status |
|---|---|
| Outlook.com / Hotmail: innlogging i nettleser (OAuth), IMAP/SMTP | 🧪 bygget, ikke testet (krever klient-ID og din konto) |
| Microsoft 365 jobbkonto (OAuth). Kan kreve godkjenning fra IT-avdelingen, ikke avklart | 🧪 bygget, ikke testet |
| Gmail: app-passord (IMAP) eller Google-innlogging (OAuth) | 🧪 bygget, ikke testet mot Google |
| Eget domene via IMAP/SMTP (f.eks. hoveautomasjon.com) | ✅ testet mot Dovecot + SMTP |
| Flere kontoer samtidig, hver med egen farge | ✅ |
| Felles innboks for alle kontoer («Alle innbokser») | ✅ |
| Passord og tokens lagres i systemets nøkkelring (libsecret / GNOME-nøkkelring), med kryptert reserve hvis nøkkelring mangler | ✅ |
| Automatisk oppsett ut fra e-postadressen (kjente leverandører, autoconfig, Thunderbird-databasen, gjetning) | ✅ |
| Delte postbokser og aliaser (send som / send på vegne av) | ⬜ |
| Lokal database: lesing og søk uten nett; synk hvert 3. minutt + straks ved ny e-post (IDLE) | ✅ (endringer uten nett køes ikke ennå) |

## 2. E-post

| Krav | Status |
|---|---|
| Tre paneler: mapper, meldingsliste, lesevindu | ✅ |
| Mappetre med undermapper på flere nivåer, uleste-teller per mappe | ✅ |
| Ny mappe / undermappe, gi nytt navn, slett mappe, tøm Søppelpost og Slettede elementer, merk alle som lest | ✅ mot serveren |
| Gruppering: Festet / I dag / I går / Tidligere denne uken / Eldre | ✅ |
| Filtre: uleste, flagget, med vedlegg | ✅ |
| Lest/ulest, flagg, fest, arkiver, slett, flytt | ✅ mot serveren |
| **Høyreklikkmeny** på meldinger, mapper, kontoer, vedlegg og kontakter, med undermenyer og piltaster | ✅ |
| Tekstmeny i tekstfelt: klipp ut, kopier, lim inn, lim inn som ren tekst, stavekontroll (nb/en) med forslag | ✅ (i appen) |
| **Flervalg**: Ctrl+klikk, Shift+klikk, Shift+piltast, Ctrl+A, klikk på avatar; massehandlinger | ✅ |
| Dra flere meldinger samtidig til en mappe | ✅ |
| Angre etter sletting og flytting (serveren endres først når angrefristen er ute) | ✅ |
| Samtalevisning (tråder), med valg om å slå av | ⬜ |
| Flagg med frist (I dag / I morgen / Denne uken / Neste uke / velg dato), «Forfaller i morgen» / «Forfalt 8. des.», merk som fullført | ✅ (påminnelsesvarsel kommer) |
| Utsett melding (snooze) med egen «Utsatt»-mappe; kommer tilbake som ulest | ✅ |
| Planlagt sending (send senere) | ⬜ |
| Angre sending (5 sekunder), gjenåpner meldingen; mislykket sending gjenåpner også | ✅ |
| Kategorier / etiketter med farger | ✅ (lagres lokalt; redigering av kategorier kommer) |
| Markere flere meldinger og gjøre handlinger på alle | ✅ |
| Avmelding fra nyhetsbrev med ett klikk (List-Unsubscribe) | ✅ |
| Varsler på skrivebordet ved ny e-post (klikk åpner meldingen) | ✅ |
| Utskrift av e-post | ⬜ |

## 3. Skrive e-post

| Krav | Status |
|---|---|
| Ny / Svar / Svar alle / Videresend med sitat av opprinnelig melding; svar merkes som besvart | ✅ |
| Velge avsenderkonto | ✅ |
| Flere signaturer | ✅ lagres (standard per konto kommer) |
| Maler og hurtigsvar | ⬜ |
| Formatering: fet, kursiv, understrek, lister, lenker, fjern formatering; innlimte bilder | ✅ |
| Autofullføring av mottakere fra kontakter og tidligere e-post | ✅ |
| Kladd lagres automatisk | ⬜ (motoren kan lagre til Kladd; automatikk kommer) |
| Kopi og Blindkopi (skjult til de trengs, fylles ut ved Svar alle, adressekontroll før sending) | ✅ |
| Stavekontroll (norsk og engelsk) | ✅ (ordbok lastes ned første gang) |
| Advarsel om glemt vedlegg («se vedlagt» uten vedlegg) og om manglende emne | ✅ |
| Bekreftelse før en påbegynt melding forkastes | ✅ |

## 4. Vedlegg og forhåndsvisning

| Krav | Status |
|---|---|
| Vedlegg vises som kort med navn og størrelse | 🎨 |
| **Forhåndsvisning i appen** uten å lagre filen: PDF, bilder, tekst/CSV, video, lyd | ✅ også for mottatt e-post |
| Forhåndsvisning av Word, Excel og PowerPoint (via konvertering til PDF med LibreOffice/OnlyOffice hvis installert) | ⬜ |
| Bla mellom flere vedlegg i forhåndsvisningen (piltaster), lagre | ✅ |
| Innebygde bilder (cid) vises i meldingen | ✅ |
| Lagre ett eller alle vedlegg (til valgt mappe), åpne i standardprogram | ✅ |
| Forhåndsvisning av lenker (hold over for å se adressen før du klikker) | ⬜ |

## 5. Dra og slipp

| Krav | Status |
|---|---|
| Dra melding til mappe i mappetreet | ✅ (i testdata) |
| **Dra filer inn** fra filbehandleren/skrivebordet til skrivevinduet = legges ved | ✅ |
| Dra filer inn på meldingslisten = starter ny e-post med filene vedlagt | ⬜ |
| **Dra vedlegg ut** til skrivebordet/filbehandleren = filen lagres der | 🧪 bygget, ikke testet med ekte filbehandler |
| Lagre e-post som .eml (høyreklikk) | ✅ (dra ut som .eml kommer) |
| Dra .eml-/.msg-filer inn = importeres til valgt mappe | ⬜ |
| Dra e-post inn i skrivevinduet = legges ved som videresendt melding | ⬜ |
| Dra e-post til kalenderen = lag avtale fra e-posten | ⬜ |
| Dra e-post mellom kontoer (kopi, siden protokollene ikke flytter på tvers) | ⬜ |
| Kopier/lim inn bilder rett i skrivevinduet, lim inn filer som vedlegg | ✅ |

## 6. Eksport og import

| Krav | Status |
|---|---|
| **Eksporter hel konto**: alle mapper og meldinger, mappestruktur, frister, kategorier, regler, signaturer og kontooppsett, i én fil (ViddeMail-arkiv) | ✅ testet |
| **Importer hel konto** fra et ViddeMail-arkiv, også til en annen konto eller maskin | 🧪 bygget, delvis testet |
| Passord tas **ikke** med i eksport som standard. Valgfritt: kryptert med egen passordfrase (AES-256-GCM) | ✅ testet |
| Eksporter mapper som **mbox** | ✅ testet |
| Eksporter valgte meldinger som **.eml** | ✅ testet |
| Importer **mbox** og **.eml** (lastes opp til kontoen) | ✅ testet |
| Importer **Outlook .pst** | 🧪 bygget, ikke testet (mangler testfil) |
| Importer **.msg**-filer | 🧪 bygget, ikke testet |
| Importer direkte fra Thunderbird- og Mailspring-profil på samme maskin | ⬜ |
| Flytte en hel konto mellom to servere (f.eks. gammelt webhotell → nytt), med fremdriftsvisning og mulighet for å fortsette etter avbrudd | ⬜ |
| Eksporter/importer kontakter (vCard .vcf, CSV) | ⬜ |
| Eksporter/importer kalender (iCalendar .ics) | ⬜ |
| Sikkerhetskopi av hele ViddeMail (alle kontoer + innstillinger), automatisk til valgt mappe, f.eks. NAS-en | ⬜ |
| Fremdrift, antall meldinger, og antall som feilet | ✅ |

## 7. Søk

| Krav | Status |
|---|---|
| Søk i avsender, emne og forhåndstekst | 🎨 |
| Fulltekstsøk i hele meldingsteksten, lokalt og raskt (SQLite FTS5) | ✅ testet |
| Søk i vedleggsnavn | ✅ (innhold i PDF kommer) |
| Søkeoperatorer: `fra:`, `til:`, `emne:`, `har:vedlegg`, `er:ulest`, `er:flagget` | ✅ (`før:`/`etter:` kommer) |
| Lagrede søk som egne mapper (smarte mapper) | ⬜ |

## 8. Regler

| Krav | Status |
|---|---|
| Regler per konto eller alle: hvis avsender/mottaker/emne/innhold/vedlegg … så flytt/merk lest/flagg/fest/kategori/slett; kjøres på ny e-post | ✅ testet |
| Kjør regel på eksisterende e-post | ✅ |
| «Lag regel fra denne meldingen» | ✅ |
| Import av regler fra Outlook (der det lar seg gjøre) | ⬜ |

## 9. Kalender

| Krav | Status |
|---|---|
| Ukevisning med ukenummer | 🎨 |
| Dag-, arbeidsuke- og månedsvisning | ⬜ |
| Synk med CalDAV (Nextcloud m.fl.), inkl. gjentakende avtaler | ✅ testet mot Radicale |
| Synk med Microsoft- og Google-kalender | ⬜ |
| Opprette og slette avtaler (CalDAV) | ✅ testet (flytte ved å dra og endre kommer) |
| Møteinvitasjoner: svar Ja / Kanskje / Nei rett fra e-posten | ⬜ |
| Påminnelser | ⬜ |
| Flere kalendere med farger, slå av/på | ⬜ |
| Norske helligdager | ⬜ |

## 10. Kontakter

| Krav | Status |
|---|---|
| Kontaktliste og kontaktkort | 🎨 |
| Synk med CardDAV | ✅ testet |
| Synk med Microsoft- og Google-kontakter | ⬜ |
| Opprette og slette kontakter | ✅ (redigering og grupper kommer) |
| «Legg til avsender i kontakter» fra e-post | ✅ |

## 11. Utseende og bruk

| Krav | Status |
|---|---|
| Mørkt og lyst tema, husker valget | ✅ |
| Følg systemets tema automatisk | ✅ |
| ViddeMail-profil: #6366F1, #8B5CF6, #161925, #F8FAFC, Inter | ✅ |
| Hurtigtaster i Outlook-stil, oversikt med «?» | ✅ |
| Innstillingsside: kontoer, signaturer, utseende, regler, import/eksport, hurtigtaster, om | 🎨 (tema og signaturredigering virker) |
| Justerbare panelbredder (dra i skillet, dobbeltklikk for standard), huskes | ✅ |
| Lesevindu til høyre, under eller av | ⬜ |
| Kompakt / vanlig / luftig radhøyde | ⬜ |
| Norsk og engelsk språk | ⬜ (norsk i dag) |
| Antall uleste i vindustittelen / oppgavelinjen | ✅ |
| Ikon i systemstatusfeltet med uleste-teller og meny | ✅ |
| Behold i statusfeltet når vinduet lukkes (valgfritt) | ✅ |
| ViddeMail som standard e-postprogram (mailto:-lenker) | ✅ |

## 12. Sikkerhet og personvern

| Krav | Status |
|---|---|
| E-post vises isolert og renset (ingen skript), med lenker åpnet i nettleseren | ✅ testet |
| Eksterne bilder blokkeres som standard (sporingspiksler), «Vis bilder» per melding eller avsender | ✅ testet |
| Advarsel ved mistenkelige lenker (tekst og adresse ulik) | ⬜ |
| Rapporter som søppelpost / phishing | ⬜ |
| S/MIME og PGP (signering/kryptering) | ⬜ (senere) |

## 13. Installasjon og distribusjon

| Krav | Status |
|---|---|
| .deb-pakke for Zorin/Ubuntu | ✅ |
| AppImage | ✅ |
| Programikon i alle størrelser | ✅ |
| Automatisk oppdatering | ⬜ |
| Publisering på GitHub (åpen kildekode eller privat repo – ikke bestemt) | ⬜ |
| Sjekk av navnet «ViddeMail» i varemerkeregister før offentlig lansering | ⬜ |
| Flathub (vises i Programvare-butikken i Zorin, Ubuntu, Fedora m.fl.): Flatpak-oppskrift og MetaInfo | 🧪 filer laget, ikke bygget; skjermbilder, lisensvalg og verifisering gjenstår |

---

## Hva som gjenstår

1. **Teste med dine ekte kontoer** (eget domene, Gmail med app-passord, Microsoft med klient-ID)
2. Microsoft- og Google-kalender og -kontakter (Graph / Google API)
3. Samtalevisning, kladd som lagres automatisk, endringer uten nett i kø, påminnelsesvarsler
4. Dra e-post ut som .eml, flytte avtaler ved å dra, redigere kontakter og kategorier
5. Lisensvalg, GitHub-publisering, automatisk oppdatering og Flathub-innsending

## 0.5.0
- ✅ Språk: norsk (bokmål) og engelsk i hele appen, også menyer, varsler og feilmeldinger. Følger systemspråket, kan byttes under Innstillinger → Utseende. Nye språk legges til som én ordbokfil (electron/locales/<språk>.json).
- ✅ Gi kontoer nytt navn (høyreklikk eller Innstillinger → Kontoer), eget avsendernavn og farge per konto.
- ✅ Kontogrupper (f.eks. bedriften) med felles innboks for gruppen.
- ✅ Ingen personlige forhåndsutfyllinger: gamle innebygde signaturer fra testversjonene ryddes bort automatisk.

## 0.6.0
- ✅ Kontoer flyttes med musa (egen musestyring, ikke systemets dra og slipp), pluss Flytt opp/ned i menyen.
- ✅ Kalender med måned, uke og dag, minikalender, kalenderliste med farger og skjul/vis, detaljkort for avtaler, side om side ved overlapp.
- ✅ Microsoft-kalendere hentes automatisk via Microsoft Graph (nye kontoer). Eksisterende kontoer får «Koble til kalender» (én ny innlogging).
- ✅ CalDAV finnes automatisk for vanlige IMAP-kontoer når serveren støtter det (samme innlogging).
- ✅ Avtaler med deltakere: Microsoft sender invitasjonen selv; for CalDAV sender ViddeMail en ekte kalenderinvitasjon på e-post.
- ✅ Deling av Microsoft-kalendere (se alle detaljer / redigere / bare ledig-opptatt), fjerne deling.
- ⬜ Deling av CalDAV-kalendere (ingen felles standard; gjøres hos leverandøren).
- ⬜ Redigere eksisterende avtaler, svare på invitasjoner fra innboksen.

## 0.8.2 – nytt ikon

- Fjellene med snøtopper ligger nå inni konvolutten (før stakk de opp bak den).

## 0.8.1 – oppdateringsvarsel

- ViddeMail sjekker GitHub ved oppstart og hver 6. time, og viser et varsel med «Last ned og installer».
- Gmail: ren «Logg inn med Google» når Google-nøkkelen er lagt inn (app-passord bare som reserve).

## 0.8.0 – kontakter og grupper

- Microsoft-kontakter (Outlook/Microsoft 365) hentes automatisk via Graph, og nye, endrede og slettede kontakter skrives tilbake.
- CardDAV-kontakter kan redigeres og slettes på serveren.
- Kontakter uten server lagres bare i ViddeMail.
- Kontaktgrupper med medlemmer (e-postadresser, virker på tvers av kontoer).
- «Send e-post til gruppen», og gruppenavnet kan skrives i Til/Kopi/Blindkopi.

## 0.7.0
- ✅ Videomøte på nye avtaler: Teams (Microsoft lager møtet når kalenderen tillater det), Jitsi (gratis, uten konto) eller innlimt lenke (Meet, Zoom, Webex).
- ✅ «Bli med»-knapp i kalenderen (detaljkort, uke/dag) og i e-post (invitasjoner og vanlige e-poster med møtelenke).
- ✅ Invitasjoner i e-post vises som kort med tid, sted, arrangør og Godta/Kanskje/Avslå. Microsoft-kontoer svarer via Microsoft; andre sender ekte kalendersvar og legger avtalen i CalDAV-kalenderen.
- ⬜ Lage Google Meet-møter (krever at ViddeMail registreres hos Google, som hos Microsoft).
