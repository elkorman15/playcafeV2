import type { Metadata } from "next";
import Link from "next/link";
import LegalShell, { legal as s } from "@/components/LegalShell";
import { FREE_CANCEL_HOURS, HOLD_MINUTES } from "@/lib/booking/core";
import { PRICE, SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Reservierungsbedingungen",
  description: "Bedingungen für Online-Reservierungen bei BiBi's playcafé: Bezahlung, Ankunft, Stornierung.",
  alternates: { canonical: "/reservierungsbedingungen" },
};

// Fristen und Preise kommen aus dem Code (lib/booking/core.ts, lib/site.ts), damit Seite und System übereinstimmen.
export default function Reservierungsbedingungen() {
  return (
    <LegalShell footer={<>© {SITE.name} · <Link href="/impressum">Impressum</Link> · <Link href="/datenschutz">Datenschutz</Link></>}>
      <h1>Reservierungsbedingungen</h1>
      <p className={s.lead}>Diese Bedingungen gelten für Reservierungen, die ihr online auf unserer Website macht. Für Feiern, Raummiete und Kurse vereinbaren wir die Bedingungen jeweils persönlich mit euch.</p>

      <div className={s.card}>
        <h2>1. Wer ist euer Vertragspartner?</h2>
        <p>{SITE.name}, Angaben zum Unternehmen im <Link href="/impressum">Impressum</Link>. Kontakt: <a href={`tel:${SITE.phone}`}>{SITE.phoneDisplay}</a>, <a href={`mailto:${SITE.email}`}>{SITE.email}</a>.</p>

        <h2>2. Reservierung</h2>
        <p>Ihr reserviert Sitzplätze in einem Bereich (Spielbereich, Babybereich, Café oder Arbeitsbereich) für einen Tag und eine Ankunftszeit. Die Reservierung ist verbindlich, sobald der Eintritt bezahlt ist und ihr die Bestätigung auf der Website und per E-Mail bekommen habt. Einen bestimmten Tisch können wir nicht zusagen; wir setzen euch beim Ankommen an einen passenden Tisch. Bei freien Plätzen kann es sein, dass ihr euch einen Tisch mit anderen Gästen teilt.</p>

        <h2>3. Preise und Bezahlung</h2>
        <p>Bei der Reservierung bezahlt ihr den Eintritt laut Preisliste: {PRICE.base} € für 1 Kind und 1 Erwachsenen, jeder weitere Erwachsene {PRICE.extraAdult} €, jedes weitere Kind {PRICE.extraKid} €. Im Arbeitsbereich könnt ihr auch ohne Kind kommen, dann zahlt ihr {PRICE.adultOnly} € pro Erwachsenem. Im Spielbereich, Babybereich und Café kommt mindestens ein Kind mit. Essen und Getränke zahlt ihr vor Ort.</p>
        <p>Bezahlt wird online über unseren Zahlungsanbieter Stripe mit den Zahlungsarten, die auf der Zahlungsseite angeboten werden. Alle Preise sind Endpreise in Euro.</p>

        <h2>4. Ankunft und Aufenthalt</h2>
        <p>Die reservierte Uhrzeit ist eure Ankunftszeit. Wir halten euren Platz {HOLD_MINUTES} Minuten ab dieser Uhrzeit. Kommt ihr später, setzen wir euch, sobald ein Platz frei ist; einen Anspruch auf den reservierten Platz gibt es dann nicht mehr. Eine feste Aufenthaltsdauer gibt es nicht.</p>
        <p>Zeigt beim Ankommen den QR-Code aus der Bestätigung oder nennt euren Namen. Es gelten unsere Hausregeln, unter anderem: Ein Erwachsener bleibt immer im playcafé und hat die Aufsicht über seine Kinder, im Spielbereich wird in Socken gespielt.</p>

        <h2>5. Stornierung durch euch</h2>
        <p>Bis {FREE_CANCEL_HOURS} Stunden vor der reservierten Uhrzeit könnt ihr kostenlos stornieren, über den Link in eurer Bestätigung oder telefonisch. Den bezahlten Eintritt erstatten wir dann vollständig auf das Zahlungsmittel zurück, mit dem ihr bezahlt habt. Das kann einige Tage dauern.</p>
        <p>Bei einer späteren Stornierung oder wenn ihr nicht kommt, erstatten wir den Eintritt nicht.</p>

        <h2>6. Absage durch uns</h2>
        <p>Müssen wir eure Reservierung absagen, etwa weil wir unvorhergesehen schließen müssen, informieren wir euch so bald wie möglich und erstatten den bezahlten Eintritt vollständig.</p>

        <h2>7. Kein Rücktrittsrecht</h2>
        <p>Für Reservierungen von Freizeitdienstleistungen zu einem bestimmten Termin besteht kein gesetzliches Rücktrittsrecht nach dem Fern- und Auswärtsgeschäfte-Gesetz (§ 18 Abs. 1 Z 10 FAGG). Es gilt die Stornoregel in Punkt 5.</p>

        <h2>8. Datenschutz</h2>
        <p>Wie wir eure Daten bei der Reservierung verarbeiten, steht in unserer <Link href="/datenschutz">Datenschutzerklärung</Link>.</p>
      </div>
    </LegalShell>
  );
}
