# Konzept: Reservierung, Bezahlung, QR-Check-in und Live-Auslastung

Ziel: Gäste sehen auf der Website, wie voll es gerade ist und in den nächsten Stunden wird, können einen Tisch oder Platz reservieren und gleich bezahlen und checken vor Ort mit einem QR-Code ein. Das Team sieht auf einem Tablet jederzeit, welcher Tisch frei, reserviert oder besetzt ist.

Grundidee: **Alles dreht sich um Tische und Sitzplätze.** Jeder Bereich besteht aus Tischen mit einer festen Zahl an Plätzen. Die Live-Auslastung ergibt sich automatisch aus dem Tischstatus, niemand muss Köpfe zählen.

---

## 1. Bereiche

Die Zahlen sind Platzhalter, bitte durch den echten Raumplan ersetzen.

| Bereich | Wer sitzt dort | Einheit | Beispiel | Buchbar als |
| --- | --- | --- | --- | --- |
| **Café-Tische** (vorne) | Gäste ohne Eintritt, Kaffee & Kuchen | Tisch (2er/4er) | 4 × 2er, 2 × 4er = 16 Plätze | Tisch, 90 Min., gratis |
| **Arbeitsbereich** | Laptop, Calls, Karenz/Homeoffice | Einzelplatz mit Steckdose | 8 Plätze | Platz, 2 h / 4 h / Tag |
| **Babybereich** (0–1 J.) | Eltern mit Babys, ruhig | Elternplatz + Baby-Kontingent | 6 Plätze, max. 6 Babys | Platz, 2 h, mit Eintritt |
| **Spielbereich** (1–5 J.) | Familien rund um das Spielgerüst | Tisch (4er) + Kinder-Kontingent | 6 Tische = 24 Plätze, max. 20 Kinder | Tisch, 2 h, mit Eintritt |

Zwei Grenzen gelten gleichzeitig:

- **Sitzplätze** (Tische) für die Erwachsenen
- **Kinder-Kontingent** pro Spielbereich (Sicherheit, Ruhe im Babybereich)

Die Auslastung eines Bereichs ist der höhere der beiden Werte. Beispiel: 3 von 6 Tischen besetzt (50 %), aber 17 von 20 Kindern (85 %) → angezeigt wird **85 % · Fast voll**.

### Online-Kontingent

Nicht alles ist online buchbar, z. B. **60 % online, 40 % für Gäste ohne Reservierung**. So steht nie jemand vor der Tür, obwohl drinnen Platz wäre, und Spontanbesuche bleiben möglich (passt zur FAQ „Kommt einfach vorbei“). Der Anteil ist pro Bereich und Wochentag einstellbar (z. B. Samstag mehr online).

---

## 2. Ablauf für Gäste

```
Website                          Bezahlung              E-Mail / Wallet            Vor Ort
───────                          ─────────              ───────────────            ───────
Bereich wählen ─► Datum & Slot ─► Personen  ─► Stripe/Mollie ─► Bestätigung ─► QR am Eingang scannen
(Café, Arbeiten,   (nur freie      (Kinder +    (Karte, EPS,     mit QR-Code      ─► Tisch wird
 Baby, Spielen)     Slots sichtbar)  Erwachsene)  Apple/Google Pay)                  zugewiesen
```

1. **Bereich wählen**: Kacheln mit Live-Auslastung (wie im Beispiel-Screenshot).
2. **Datum und Zeitfenster**: Es werden nur Slots angezeigt, in denen im Online-Kontingent noch ein passender Tisch frei ist. Slots starten zur vollen und halben Stunde.
3. **Personen**: Kinder und Erwachsene. Der Preis kommt aus der bestehenden Formel `entryPrice()` in `lib/site.ts` (12 € + 4 € je weiterem Erwachsenen + 6 € je weiterem Kind).
4. **Tisch**: wird automatisch zugewiesen (kleinster passender Tisch). Optional später: Gast wählt im Tischplan.
5. **Kontakt**: Name, E-Mail, Telefon (für Rückfragen), Checkbox Datenschutz.
6. **Bezahlen** (siehe Abschnitt 4). Der Tisch ist für 10 Minuten vorgemerkt, bis die Zahlung durch ist.
7. **Bestätigung** per E-Mail mit QR-Code, Termin, Bereich, Link „Stornieren/Ändern“ und „Zum Kalender hinzufügen“ (.ics).

### Was kostet was

| Bereich | Online | Vor Ort |
| --- | --- | --- |
| Spielbereich / Babybereich | Eintritt wird online bezahlt, vor Ort nichts mehr | Konsumation extra |
| Arbeitsbereich | Platzpauschale, z. B. 2 h inkl. 1 Kaffee | weitere Konsumation |
| Café-Tisch | kostenlos reservierbar, nur E-Mail-Bestätigung | alles vor Ort |

### Storno und Verspätung

- Kostenlos stornieren bis 24 h vorher → Geld zurück. Danach: Gutschrift für einen anderen Tag statt verfallen (freundlicher für Familien mit kranken Kindern).
- Tisch wird 15 Minuten gehalten. Danach wird er automatisch für Walk-ins freigegeben, die Buchung bleibt gültig (Gast bekommt dann den nächsten freien Tisch).

---

## 3. Ablauf vor Ort

### Tablet am Eingang (Team-App, PWA unter `/team`)

- **QR scannen** (Kamera des Tablets): zeigt Name, Personen, bezahlt ja/nein, zugewiesenen Tisch → „Einchecken“.
- **Walk-in**: Knopf „+ Gäste ohne Reservierung“ → Bereich, Kinder, Erwachsene → System schlägt freien Tisch vor → Eintritt wie gewohnt an der Kassa.
- **Tischplan** pro Bereich mit Farben:
  - grün = frei
  - gelb = reserviert (Gast kommt in < 30 Min.)
  - rot = besetzt (mit „seit 1:20 h“)
  - grau = abräumen
- Antippen eines Tisches: einchecken, freigeben, abräumen erledigt, Personen ändern.
- Einfache Anmeldung mit Team-PIN, das Tablet bleibt angemeldet.

### QR-Code am Tisch

Jeder Tisch bekommt einen kleinen QR-Aufkleber (`/t/<code>`). Gäste scannen ihn mit dem Handy:

- **„Ich sitze hier“**: Selbst-Check-in für Walk-ins ohne Umweg über das Tablet (Anzahl Personen eingeben)
- **„Wir gehen“**: Tisch wird freigegeben, das Team sieht „abräumen“
- Später möglich: Karte ansehen, am Tisch bestellen, WLAN-Passwort anzeigen

So bleibt der Tischstatus aktuell, auch wenn viel los ist. Vergisst jemand den Check-out, fragt das Tablet nach Ablauf des Zeitfensters + 30 Min. nach: „Tisch 4 noch besetzt?“

### Zwei QR-Codes, zwei Aufgaben

| QR-Code | Wo | Wer scannt | Wofür |
| --- | --- | --- | --- |
| Buchungs-QR | E-Mail / Handy des Gastes | Team-Tablet | Reservierung prüfen und einchecken |
| Tisch-QR | Aufkleber am Tisch | Handy des Gastes | Selbst-Check-in / Check-out, Karte |

---

## 4. Bezahlung

**Empfehlung: Stripe Checkout** (oder Mollie, beide EU-tauglich):

- Karte, **EPS** (österreichische Online-Überweisung), Apple Pay, Google Pay
- Gebühren ca. 1,5 % + 0,25 € pro europäischer Kartenzahlung, keine Grundgebühr
- Wir speichern keine Kartendaten; die Zahlungsseite läuft bei Stripe
- Bestätigung kommt per Webhook (`/api/zahlung/webhook`), erst dann wird die Buchung „bestätigt“
- Rückerstattung bei Storno per Knopfdruck in der Team-App

Zu klären mit dem Steuerberater: Rechnung/Beleg für Online-Zahlungen und wie die online bezahlten Eintritte in der Registrierkasse (RKSV) verbucht werden.

---

## 5. Live-Auslastung auf der Website

Ein Abschnitt „Live-Auslastung“ (Startseite und Reservierungsseite), eine Karte pro Bereich:

- **Ring mit Prozent** und Status:

  | Auslastung | Status | Text |
  | --- | --- | --- |
  | 0–49 % | Entspannt (grün) | Viel Platz zum Spielen und Genießen. Kommt einfach vorbei! |
  | 50–79 % | Gut besucht (gelb) | Es ist was los, ein Platz findet sich noch. |
  | 80–99 % | Fast voll (orange) | Nur noch wenige Plätze. Am besten kurz reservieren. |
  | 100 % | Voll (rot) | Gerade alles belegt. Schaut auf die nächsten Stunden. |

- **Freie Plätze** konkret: „2 Tische frei“ / „3 Arbeitsplätze frei“ (hilfreicher als nur Prozent)
- **Nächste Stunden** (3 Balken), berechnet aus:
  1. bestätigten Reservierungen in dem Zeitfenster
  2. Gästen, die jetzt da sind und voraussichtlich noch bleiben (typische Aufenthaltsdauer)
  3. erwarteten Walk-ins (Durchschnitt der letzten Wochen für diesen Wochentag und diese Uhrzeit, anfangs ein fester Schätzwert)
- Hinweis „live · aktualisiert vor 1 Min.“; außerhalb der Öffnungszeiten „Geschlossen, morgen ab 9 Uhr“
- Knopf „Platz reservieren“ direkt in jeder Karte

Technisch: öffentliche API `/api/auslastung` liefert **nur Zahlen pro Bereich**, keine Namen oder Tische. Die Seite fragt alle 30 Sekunden nach (bzw. Server-Sent Events). Die Seite bleibt vorgerendert, nur das Widget lädt Daten nach.

---

## 6. Technik (passend zum bestehenden Projekt)

Das Projekt ist Next.js 16 mit `standalone`-Server auf Coolify. Das bleibt so, dazu kommt:

| Baustein | Wahl | Warum |
| --- | --- | --- |
| Datenbank | **PostgreSQL** als Coolify-Ressource | gleichzeitige Buchungen sauber sperren (keine Doppelbuchung) |
| Datenzugriff | Drizzle ORM oder `postgres`-Paket | schlank, TypeScript |
| Zahlung | Stripe Checkout + Webhook | siehe oben |
| E-Mail | bestehender Hostinger-SMTP (`lib/mailer.ts`) | Bestätigung mit QR-Code als Bild |
| QR erzeugen | `qrcode`-Paket | Code enthält nur ein zufälliges Token, keine Daten |
| QR scannen | `BarcodeDetector` im Browser, Fallback `jsQR` | kein App-Store nötig |
| Team-App | Route `/team`, PWA, PIN-Login, Cookie | läuft auf jedem Tablet |
| Live-Daten | Polling 30 s oder SSE | einfach, kein extra Dienst |

### Datenmodell

```
areas          id, name, kind (cafe|work|baby|play), kid_capacity, online_share, slot_minutes
tables         id, area_id, label ("T4"), seats, qr_token, active
bookings       id, area_id, start_at, end_at, adults, kids, name, email, phone,
               source (online|walkin|table_qr), status, token (für Buchungs-QR),
               price_cents, payment_id, created_at
               status: pending_payment → confirmed → checked_in → completed
                                       ↘ cancelled / no_show
booking_tables booking_id, table_id          (eine Gruppe kann 2 Tische brauchen)
table_events   table_id, at, action (check_in|check_out|cleared)   → Historie für Prognose
```

Doppelbuchungen verhindert eine Datenbank-Regel (Exclusion Constraint: derselbe Tisch darf sich zeitlich nicht überschneiden).

### Neue Seiten und Endpunkte

```
/reservieren                    Buchungsstrecke
/reservierung/[token]           eigene Buchung ansehen, QR, stornieren
/t/[qr_token]                   Tisch-QR: einchecken / gehen
/team                           Tablet: Tischplan, Scan, Walk-ins
/api/auslastung                 öffentliche Live-Zahlen
/api/verfuegbarkeit?area&date   freie Slots
/api/buchung                    Buchung anlegen → Stripe-Checkout-Link
/api/zahlung/webhook            Stripe bestätigt Zahlung
/api/team/...                   Check-in, Walk-in, Tischstatus (nur mit PIN-Cookie)
```

### Sicherheit und Datenschutz

- QR-Codes enthalten nur lange Zufalls-Token, nicht erratbar
- Gästedaten nur für die Reservierung, automatische Löschung 30 Tage nach dem Besuch; Datenschutzerklärung um Stripe und Reservierung ergänzen
- Öffentliche Auslastung nur als Summen pro Bereich
- Rate-Limit und Honeypot wie beim Anfrageformular, CSP um Stripe-Weiterleitung ergänzen

---

## 7. Umsetzung in Phasen

| Phase | Inhalt | Nutzen |
| --- | --- | --- |
| **1. Live-Auslastung** | Datenbank, Bereiche und Tische anlegen, Team-Tablet mit Tischplan (antippen: frei/besetzt), Widget auf der Website | sofort sichtbar, ohne Zahlung, Team gewöhnt sich ans Tablet |
| **2. Reservierung** | Buchungsstrecke, Bestätigungs-Mail mit QR, Scan am Tablet, No-Show-Freigabe | Planbarkeit, Café-Tische gratis buchbar |
| **3. Online-Zahlung** | Stripe, Storno/Gutschrift, Arbeitsplatz-Pauschale | Eintritt vorab bezahlt, weniger No-Shows |
| **4. Tisch-QR und Prognose** | Aufkleber, Selbst-Check-in/-out, „Nächste Stunden“ aus echter Historie, Statistik | weniger Arbeit fürs Team, genauere Anzeige |

Anpassungen an der bestehenden Seite: Menüpunkt bzw. Knopf „Reservieren“ im Header neben „Anfrage senden“, FAQ „Muss ich vorher reservieren?“ umformulieren („Nein, aber ihr könnt euch einen Platz sichern“).

## Offene Fragen

1. Echter Raumplan: wie viele Tische, mit wie vielen Plätzen, pro Bereich? Kinder-Höchstzahl im Spiel- und Babybereich?
2. Soll der Babybereich eigene Tische haben oder Teil des Spielbereichs sein?
3. Wie lange sind die Zeitfenster (2 h für Familien?) und gibt es eine Höchstdauer an Samstagen?
4. Arbeitsplatz: Pauschale ja/nein, und wie viel?
5. Café-Tische: gratis reservierbar oder nur Walk-in?
6. Stripe oder Mollie? Gibt es schon ein Kassensystem, mit dem es zusammenspielen soll?
