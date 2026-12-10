# playcafeV2 – BiBi's playcafé Website

One-Pager für das Kindercafé in der Millennium City Wien, gebaut mit **Next.js 16 (App Router, TypeScript)**. Deployment wie bei bibis2: mehrstufiges Dockerfile auf `node:24-slim`, das einen Node-Server auf Port 3000 startet (Next.js `standalone`). Alle Seiten sind beim Build vorgerendert.

## Entwicklung

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # Produktions-Build (.next/standalone) + CSP-Hashes
npm start          # Build lokal starten (vorher .next/static und public nach .next/standalone kopieren, siehe Dockerfile)
npm run typecheck
```

Die Domain wird über `NEXT_PUBLIC_SITE_URL` gesetzt (Standard: `https://bibis-playcafe.at`) und gilt für Canonical, Open Graph, JSON-LD, `robots.txt` und `sitemap.xml`.

## Aufbau

| Pfad | Inhalt |
| --- | --- |
| `app/layout.tsx` | Grundgerüst, Metadaten, Schriften (`next/font`, lokal ausgeliefert) |
| `app/page.tsx` | Startseite, JSON-LD (Café, FAQ, WebSite) |
| `app/impressum`, `app/datenschutz`, `app/not-found.tsx` | Rechtliche Seiten und 404 (`legal.module.css`) |
| `app/manifest.ts`, `robots.ts`, `sitemap.ts` | PWA- und SEO-Dateien, beim Build erzeugt |
| `app/globals.css` | Design-Tokens und Styles der Startseite |
| `components/home/*` | Abschnitte der Startseite (Server Components, kein JS im Browser) |
| `components/Header`, `Inquiry`, `MenuTabs`, `PriceCalculator`, `SignupForm`, `Opening` | Interaktive Teile (Client Components) |
| `lib/site.ts` | Zentrale Daten: Kontakt, Navigation, Preise, FAQ |
| `app/api/anfrage/route.ts`, `lib/mailer.ts` | Anfrageformular → E-Mail über Hostinger-SMTP |
| `public/` | Logo, Icons, OG-Bild, Service Worker |
| `scripts/csp-hashes.mjs` | Setzt nach dem Build pro Seite eine CSP mit SHA-256-Hashes der Inline-Skripte |
| `next.config.ts` | `standalone`-Output, Sicherheits-Header, Cache-Header, Weiterleitungen alter URLs |
| `Dockerfile` | Wie bibis2: `deps` → `build` → `runner` auf `node:24-slim`, Port 3000 |
| `legacy/` | Nur lokal (in `.gitignore`): die alte statische HTML-Version zum Nachschlagen |

## Deployment mit Coolify

Wie bei bibis2: Neue Ressource aus dem Repo, Build Pack „Dockerfile“, **Port 3000**. Standard-Domain ist `https://bibis-playcafe.at`, abweichend per Build-Argument `NEXT_PUBLIC_SITE_URL`. HTTPS übernimmt Coolify (Traefik). Der Container läuft als Benutzer `node` und hat einen Healthcheck. Alte URLs (`/impressum.html` usw.) werden per 308 auf die neuen Pfade umgeleitet.

### Anfrageformular (E-Mail über Hostinger)

Das Formular „Anfrage senden“ schickt die Angaben über `/api/anfrage` per SMTP an euer Hostinger-Postfach. In Coolify unter **Environment Variables** (Laufzeit, *nicht* als Build-Argument) eintragen:

| Variable | Wert |
| --- | --- |
| `SMTP_USER` | Hostinger-Postfach, z. B. `hallo@bibis-playcafe.at` |
| `SMTP_PASS` | Passwort dieses Postfachs |
| `MAIL_TO` | optional: Empfänger der Anfragen (Standard: `SMTP_USER`) |
| `SMTP_HOST`, `SMTP_PORT` | optional, Standard `smtp.hostinger.com` und `465` |

Die Antwort-Adresse der Mail ist die E-Mail der anfragenden Person, ein Klick auf „Antworten“ genügt. Schutz: Honeypot-Feld, max. 5 Anfragen pro IP in 10 Minuten, Längenbegrenzung, nur Anfragen von der eigenen Seite. Fehlen die Zugangsdaten, zeigt das Formular einen Hinweis statt still zu scheitern.

### Reichweitenmessung mit Umami (selbst gehostet)

Wie bei fm-app: In Umami eine Website für `bibis-playcafe.at` anlegen und in Coolify als **Build-Argumente** (die Werte werden beim Build eingebettet, nach Änderung neu deployen) eintragen:

| Variable | Wert |
| --- | --- |
| `NEXT_PUBLIC_UMAMI_SCRIPT_URL` | z. B. `https://analytics.example.com/script.js` |
| `NEXT_PUBLIC_UMAMI_HOST_URL` | optional, z. B. `https://analytics.example.com` |
| `NEXT_PUBLIC_UMAMI_WEBSITE_ID` | Website-ID aus Umami |

Ohne Script-URL oder Website-ID wird nichts geladen. Die Origins landen automatisch in der CSP (Header und Meta-CSP). Messung cookielos, mit Do Not Track, nur UTM-Parameter bleiben in der URL. Events (erscheinen in Umami beim ersten Senden): `cta_click` (`target`, `placement`), `inquiry_open` und `inquiry_sent` (`type`). Weitere Klicks lassen sich per `data-analytics-event="…"` und `data-analytics-<feld>="…"` im Markup erfassen, Code-Events über `trackEvent()` aus `lib/analytics.ts`.

Lokal testen:

```bash
docker build -t bibis3 .
docker run --rm -p 3000:3000 bibis3
```

## Reservierung, Live-Auslastung und Team-App

Alles läuft im selben Container, ohne extra Dienst. Die Daten liegen in einer SQLite-Datei (`node:sqlite`, in Node eingebaut).

| Pfad | Inhalt |
| --- | --- |
| `/#auslastung` | Live-Auslastung pro Bereich (Ring mit %, freie Plätze, nächste Stunden) |
| `/reservieren` | Buchungsstrecke: Bereich → Personen → Tag → Uhrzeit → Angaben → Eintritt bezahlen (nur Bereiche mit Eintritt) |
| `/reservierungsbedingungen` | Bedingungen für Online-Reservierungen (Fristen und Preise kommen aus dem Code) |
| `/reservierung/<token>` | Bestätigung mit QR-Code und Code, Storno (bezahlter Eintritt: bis 24 h vorher) |
| `/team` | Tablet am Eingang: Tischplan, Reservierungen, QR scannen, Gäste ohne Reservierung, **Sperrzeiten** (Feiern, Kurse, Schließtage), **Einrichtung** (Bereiche, Tische, Plätze) |
| `lib/booking/*` | Logik: Datenbank, Belegung, Stripe, Mails, QR, Team-Login |
| `docs/reservierung-auslastung-konzept.md` | Wie das System funktioniert und warum |

### Einrichten in Coolify

1. **Persistenter Speicher** (wichtig, sonst sind Reservierungen nach jedem Deploy weg): Ressource → *Persistent Storage* → *Add* → Volume, Ziel-Pfad `/app/data`.
2. **Environment Variables** (Laufzeit):

| Variable | Wert |
| --- | --- |
| `TEAM_PIN` | PIN für `/team`, mind. 6 Zeichen. Neue PIN = alle Tablets abgemeldet |
| `STRIPE_SECRET_KEY` | `sk_test_…` bzw. `sk_live_…` (leer = keine Online-Zahlung, „Eintritt vor Ort“) |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` vom Webhook-Endpunkt |

3. Deployen, `/team` auf dem Tablet öffnen, mit der PIN anmelden und unter **Einrichtung** die echten Bereiche, Tische und Plätze eintragen. Beim ersten Start stehen dort nur Platzhalter. Am Tablet „Zum Home-Bildschirm hinzufügen“, dann startet es wie eine App.

Die Bestätigungs-Mails gehen über dieselben SMTP-Zugangsdaten wie das Anfrageformular.

### Stripe einrichten (Schritt für Schritt)

1. Konto auf [stripe.com](https://dashboard.stripe.com/register) anlegen: Firmendaten, Bankkonto für Auszahlungen, Ausweis. Bis die Prüfung durch ist, geht alles im **Testmodus**.
2. *Einstellungen → Zahlungsmethoden*: **Karten, EPS, Apple Pay, Google Pay** einschalten. Die Zahlungsseite zeigt automatisch, was eingeschaltet ist.
3. *Einstellungen → Branding*: Logo und Farbe (`#EC9B86`) hochladen, damit die Zahlungsseite nach BiBi's aussieht. *Einstellungen → Öffentliche Details*: Name „BiBi's playcafé“, Telefon, E-Mail.
4. *Entwickler → API-Schlüssel*: den **Geheimschlüssel** (`sk_test_…`) kopieren → in Coolify als `STRIPE_SECRET_KEY`.
5. *Entwickler → Webhooks → Endpunkt hinzufügen*:
   - URL: `https://bibis-playcafe.at/api/stripe/webhook`
   - Ereignisse: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`
   - Danach das **Signatur-Geheimnis** (`whsec_…`) anzeigen → in Coolify als `STRIPE_WEBHOOK_SECRET`.
6. Neu deployen und testen: im Spielbereich auf `/reservieren` buchen, mit Testkarte `4242 4242 4242 4242`, beliebiges Ablaufdatum in der Zukunft, beliebige Prüfnummer bezahlen. Die Bestätigung erscheint, die Mail kommt, im Tablet steht „bezahlt“. Storno auf der Bestätigungsseite testen (Geld geht zurück).
7. **Live schalten**: Im Dashboard auf Live-Modus wechseln, Schritt 4 und 5 dort wiederholen (`sk_live_…`, neuer `whsec_…`), in Coolify ersetzen, neu deployen.

Mit dem Steuerberater klären: wie online bezahlte Eintritte in der Registrierkasse erfasst werden und welcher Beleg dafür ausgestellt wird. Stripe kann unter *Einstellungen → E-Mails* automatisch Zahlungsbelege verschicken.

### Lokal testen

```bash
TEAM_PIN=123456 npm run dev   # Datenbank landet in ./data (nicht im Git)
```

## Was eingebaut ist

**Performance**
- Alle Seiten vorgerendert, Inhalte als Server Components: nur Header, Tabs, Rechner, Formulare und Dialog laden JavaScript
- Schriften über `next/font` selbst gehostet, mit Fallback-Metriken gegen Layout-Sprünge
- Logo vorgeladen mit `fetchpriority=high`, alle Grafiken als Inline-SVG
- Hash-Dateinamen unter `/_next/static/` → 1 Jahr `immutable` gecacht (macht Next.js automatisch); gzip; Service Worker

**Barrierefreiheit (WCAG 2.2 AA)**
- Skip-Link, sichtbarer Fokus, eine H1 und saubere Überschriften (auch im Footer)
- Tabs nach WAI-ARIA (Pfeiltasten, Pos1/Ende), nativer `<dialog>` mit Fokus-Rückgabe
- Rechner kündigt das Ergebnis als ein Satz in einer Live-Region an
- Fehlermeldungen per `aria-describedby`/`aria-invalid` an Felder gekoppelt
- Listen statt `div`-Suppen, aktiver Navigationspunkt per `aria-current`
- `prefers-reduced-motion`, Windows-Kontrastmodus, Druckansicht, Klickflächen ≥ 44 px, keine Hover-Sprünge auf Touch-Geräten

**Sicherheit & Datenschutz**
- CSP ohne `'unsafe-inline'` für Skripte (Hashes pro Seite), HSTS, nosniff, Referrer-, Permissions-Policy, COOP
- Keine Anfragen an Google Fonts mehr, keine Cookies, kein Tracking

## Vor dem Livegang

- [ ] Geschäfts-E-Mail in `lib/site.ts` eintragen
- [x] Impressum und Datenschutz ausgefüllt (GISA-Zahl, keine UID, office@bibis-playcafe.at, Hosting bei Hostinger, kein Newsletter)
- [ ] Koordinaten und Öffnungszeiten prüfen
- [ ] Hostinger-Zugangsdaten (`SMTP_USER`, `SMTP_PASS`) in Coolify eintragen und eine Test-Anfrage senden
- [ ] Google Business Profile, Search Console (Sitemap einreichen), PageSpeed Insights
- [ ] Echte Fotos ergänzen
- [ ] Coolify: Volume `/app/data`, `TEAM_PIN` setzen, unter `/team` → Einrichtung die echten Tische eintragen
- [ ] Reservierungsbedingungen (`/reservierungsbedingungen`) von WKO, Steuerberater oder Anwalt prüfen lassen
- [ ] Stripe einrichten (siehe oben), Testbuchung mit Testkarte, dann live schalten
