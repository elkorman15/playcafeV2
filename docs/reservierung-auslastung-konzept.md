# Reservierung, Live-Auslastung und Team-App: wie das System funktioniert

Ein System für alles: Website, Reservierungen und das Tablet am Eingang greifen auf dieselben Daten zu. Was das Team am Tablet einträgt, sieht man sofort auf der Website.

## Grundregeln

1. **Alles hängt an Sitzplätzen.** Jeder Bereich hat Tische, jeder Tisch hat Plätze. Auslastung = belegte Plätze ÷ alle Plätze des Bereichs.
2. **Bereiche und Tische sind frei einstellbar** in der Team-App unter *Einrichtung*: Name, Untertitel, Tische mit Plätzen, übliche Aufenthaltsdauer, Preisart, online reservierbar ja/nein.
3. **Tische können geteilt werden.** Sitzen an einem 6er-Tisch 2 Personen, sind dort noch 4 Plätze frei. Das Team entscheidet beim Hinsetzen, ob jemand dazukommt. Eine Gruppe kann auch auf mehrere Tische verteilt werden.
4. **Keine feste Endzeit.** Die Uhrzeit einer Reservierung ist die Ankunft. Für die Planung rechnet das System mit der üblichen Dauer des Bereichs (z. B. 2 Stunden). Wer länger bleibt, bleibt: Der Platz zählt so lange als belegt, bis das Team „Gegangen“ antippt.
5. **Online wird nur der Eintritt bezahlt.** In allen Bereichen wird der Platz erst fest, wenn der Eintritt über Stripe bezahlt ist. Eintritt wird in allen Bereichen bezahlt, auch im Café (dort sitzen die Eltern). Nur im Arbeitsbereich kann man auch ohne Kind kommen und zahlt dann 5 € Eintritt pro Erwachsenem. Ohne Stripe-Schlüssel funktioniert alles genauso, dann steht „Eintritt vor Ort“.
6. **Kein Online-Kontingent.** Online kann alles reserviert werden, was frei ist.

## Bereiche (in der Team-App änderbar)

| Bereich | Wer braucht einen Platz | Online zu bezahlen |
| --- | --- | --- |
| Spielbereich | nur Erwachsene (Kinder spielen) | Eintritt laut Preisliste |
| Babybereich | nur Erwachsene (Elternplätze) | Eintritt laut Preisliste |
| Café | nur Erwachsene (Eltern sitzen, Kinder spielen) | Eintritt laut Preisliste |
| Arbeitsbereich | Erwachsene | Eintritt laut Preisliste, ohne Kind 5 € pro Erwachsenem |

„Mit Eintritt“ und „Kinder brauchen einen eigenen Platz“ sind pro Bereich ein Häkchen. Tische und Plätze sind beim ersten Start nur Platzhalter, bis der echte Raumplan eingetragen ist. Übliche Dauer: 2 Stunden (änderbar).

## Wann ist ein Platz frei?

Für jede Uhrzeit rechnet das System, wie viele Plätze im Zeitraum *Ankunft bis Ankunft + übliche Dauer* höchstens belegt sind:

- Gäste, die gerade da sind: mindestens die übliche Dauer ab Ankunft, und solange sie da sind immer noch 15 Minuten ab jetzt
- bezahlte Reservierungen: ab ihrer Uhrzeit für die übliche Dauer
- Reservierungen, die gerade bezahlt werden: höchstens 35 Minuten blockiert, dann verfällt die Zahlungsseite

Ist für eine Gruppe nicht genug frei, ist die Uhrzeit ausgegraut. Gebucht wird in einer Datenbank-Transaktion, zwei Gäste können also nicht gleichzeitig den letzten Platz bekommen.

## Wenn jemand nicht kommt

- Der Platz wird **15 Minuten** ab der reservierten Uhrzeit gehalten.
- Danach gibt das System den Platz automatisch für Gäste ohne Reservierung frei. Auf dem Tablet steht „überfällig, Platz freigegeben“.
- Die Reservierung bleibt gültig: Kommt der Gast doch noch, wird er eingecheckt, wenn etwas frei ist.
- Bezahlter Eintritt: kostenlos stornieren bis 24 Stunden vorher (automatische Rückerstattung), danach und bei Nichterscheinen keine Rückerstattung. Der Gast bestätigt das beim Buchen.
- Die 15 Minuten und die 24 Stunden sind Vorschläge und in `lib/booking/core.ts` schnell geändert.

So steht kein Platz leer, weil jemand nicht kommt, und wer nicht kommt, hat trotzdem bezahlt.

## Ablauf für Gäste

1. Startseite: Live-Auslastung ansehen, „Platz reservieren“.
2. Bereich → Erwachsene/Kinder → Tag → Uhrzeit (nur freie) → Name, E-Mail, Telefon optional.
3. Bei Bereichen mit Eintritt: Eintritt bei Stripe bezahlen (Karte, EPS, Apple Pay, Google Pay).
4. Bestätigungsseite und E-Mail mit **QR-Code** und **4-stelligem Code**, Link zum Stornieren.

## Ablauf vor Ort (Tablet, `/team`)

- **Ankunft mit Reservierung**: QR-Code scannen, Code eintippen oder im Tab *Reservierungen* nach dem Namen suchen → „Einchecken“. Das System schlägt einen Tisch vor (zuerst ein leerer passender, sonst einer mit genug freien Plätzen, sonst verteilt), das Team kann andere Tische antippen.
- **Ankunft ohne Reservierung**: „+ Ohne Reservierung“ oder freien Tisch antippen → Bereich, Personen, optional Name → Tisch.
- **Gäste gehen**: Tisch antippen → „Gegangen“. Erst dann ist der Platz wieder frei, das ist der wichtigste Handgriff fürs Team.
- **Umsetzen**: Tisch antippen → „Umsetzen“.
- **Tischplan**: grün = frei, gelb = teilweise belegt, rot = voll; pro Gruppe „seit 1:20 h“, rot markiert, wenn länger als üblich.
- Vergessene Gruppen werden nach 12 Stunden automatisch ausgetragen.

## Sperrzeiten: Feiern, Kurse, Schließtage

Feiern, Raummiete und Kurse laufen weiter über „Anfrage senden“ und werden persönlich vereinbart. Sobald etwas zugesagt ist, trägt das Team in der Team-App unter *Sperrzeiten* ein: Datum, von–bis oder ganzer Tag, ganzer Raum oder ein Bereich, interne Notiz.

- In dieser Zeit kann niemand online reservieren (eine Uhrzeit ist gesperrt, wenn die Sperrzeit in die geplanten 2 Stunden fällt).
- Die Live-Auslastung zeigt „nicht verfügbar“ mit Uhrzeit, die Notiz erscheint nie auf der Website.
- Gibt es in der Zeit schon Reservierungen, zeigt die Team-App sie mit Name, Telefon und Code an. Das Team klärt das mit den Gästen und storniert mit Rückerstattung.
- Am Tablet sieht man im Tischplan, wenn ein Bereich heute gesperrt ist.

Offen: ob Kurse (z. B. vormittags im Spielbereich) während der Öffnungszeit laufen. Falls ja, einfach als Sperrzeit für den Spielbereich eintragen.

## Live-Auslastung auf der Website

Pro Bereich: Ring mit Prozent der belegten Sitzplätze, Ampel (Entspannt / Gut besucht / Fast voll / Voll), „X Plätze frei · Y Tische ganz frei“, und die nächsten 3 Stunden aus Reservierungen und Gästen, die schon da sind. Aktualisiert sich alle 30 Sekunden. Außerhalb der Öffnungszeiten: „Gerade geschlossen, wieder offen …“ und was für den nächsten Tag schon reserviert ist. Es werden nur Zahlen gezeigt, keine Namen.

## Datenschutz

- QR-Codes enthalten nur einen zufälligen Link, keine Daten.
- Name, E-Mail, Telefon und Anmerkung werden 30 Tage nach dem Besuch automatisch gelöscht.
- Kartendaten sieht nur Stripe.
- Datenschutzerklärung ist ergänzt (Reservierung, Stripe, Live-Auslastung).

## Was später dazukommen kann

- Prognose für die nächsten Stunden zusätzlich aus Erfahrungswerten (typische Walk-ins je Wochentag und Uhrzeit)
- Statistik: Auslastung pro Tag und Stunde, No-Show-Quote
- Erinnerungs-Mail am Vortag
- Öffnungszeiten und Sonderschließtage in der Einrichtung statt im Code (`lib/booking/time.ts`)
