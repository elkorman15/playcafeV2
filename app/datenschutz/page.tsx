import type { Metadata } from "next";
import Link from "next/link";
import LegalShell, { legal as s } from "@/components/LegalShell";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Datenschutz",
  robots: { index: false, follow: true },
  alternates: { canonical: "/datenschutz" },
};

export default function Datenschutz() {
  return (
    <LegalShell footer={<>© {SITE.name} · <Link href="/impressum">Impressum</Link> · <Link href="/reservierungsbedingungen">Reservierungsbedingungen</Link></>}>
      <h1>Datenschutzerklärung</h1>
      <p className={s.lead}>Wir verarbeiten personenbezogene Daten nur auf Grundlage der DSGVO und des österreichischen Datenschutzgesetzes (DSG).</p>
      <div className={s.card}>
        <h2>Verantwortlicher</h2>
        <address>BiBi&apos;s playcafé (in Gründung), DI Akram El-Kormany<br />Handelskai 94–96, Millennium City, 1200 Wien<br />E-Mail: <a href={`mailto:${SITE.email}`}>{SITE.email}</a></address>
        <h2>Besuch der Website</h2>
        <p>Beim Aufruf der Website speichert unser Hosting-Anbieter technisch notwendige Daten (IP-Adresse, Datum, Uhrzeit, aufgerufene Seite, Browser) in Server-Logfiles. Das dient dem sicheren Betrieb der Website (Art. 6 Abs. 1 lit. f DSGVO). Hosting-Anbieter: Hostinger International Ltd. (Zypern, EU).</p>
        <h2>Cookies und Tracking</h2>
        <p>Wir setzen für Besucher:innen keine Cookies und keine Marketing- oder Werbe-Tracker ein. Nur die interne Team-Anmeldung unseres Personals nutzt ein technisch notwendiges Cookie.</p>
        <h2>Reichweitenmessung mit Umami</h2>
        <p>Um zu verstehen, wie unsere Website genutzt wird, setzen wir das Open-Source-Tool Umami ein, das wir selbst auf einem eigenen Server betreiben. Umami arbeitet ohne Cookies und ohne geräteübergreifende Kennung. Erfasst werden aufgerufene Seiten, die verweisende Website, Kampagnen-Parameter (utm_*), ungefähre Herkunft auf Länderebene, Browser, Betriebssystem und Gerätetyp sowie Klicks auf wichtige Schaltflächen (z. B. „Anfrage senden“, Anfahrt, Instagram) und die Art einer gesendeten Anfrage. Namen, E-Mail-Adressen und Inhalte eurer Anfragen werden nicht an Umami übermittelt. Eure IP-Adresse wird nur kurz zur Bildung einer anonymen, regelmäßig wechselnden Besuchskennung verwendet und nicht gespeichert. Ist in eurem Browser „Do Not Track“ aktiviert, findet keine Messung statt. Rechtsgrundlage ist unser berechtigtes Interesse an einer datensparsamen Reichweitenmessung (Art. 6 Abs. 1 lit. f DSGVO). Die Daten werden nicht an Dritte weitergegeben.</p>
        <h2>Schriftarten</h2>
        <p>Die Schriften „Fredoka“ und „Nunito“ werden direkt von unserem Server ausgeliefert. Beim Besuch der Website werden dafür keine Daten an Google oder andere Dritte übertragen.</p>
        <h2>Anfrage- und Kontaktformular</h2>
        <p>Wenn ihr uns über das Anfrageformular oder per E-Mail kontaktiert, verarbeiten wir eure Angaben (Art der Anfrage, Name, E-Mail-Adresse, Wunschtermin, Anzahl der Kinder und eure Nachricht), um eure Anfrage zu beantworten (Art. 6 Abs. 1 lit. b DSGVO). Das Formular schickt eure Angaben als E-Mail an unser Postfach; die Website selbst speichert sie nicht. Unser E-Mail-Postfach wird von Hostinger International Ltd. (Zypern, EU) betrieben. Wir löschen die Daten nach Erledigung, sofern keine gesetzlichen Aufbewahrungspflichten bestehen.</p>
        <h2>Online-Reservierung</h2>
        <p>Wenn ihr online einen Platz reserviert, verarbeiten wir Bereich, Datum, Uhrzeit, Anzahl der Erwachsenen und Kinder, Name, E-Mail-Adresse, optional Telefonnummer und Anmerkung, um die Reservierung durchzuführen, euch die Bestätigung mit QR-Code zu schicken und euch vor Ort einzuchecken (Art. 6 Abs. 1 lit. b DSGVO). Der QR-Code enthält nur einen zufälligen Link zu eurer Reservierung. Die Daten liegen auf unserem Server bei Hostinger International Ltd. (Zypern, EU). Name, E-Mail-Adresse, Telefonnummer und Anmerkung löschen wir automatisch 30 Tage nach dem Besuch; übrig bleiben nur anonyme Zahlen (z. B. Anzahl der Plätze), die wir für die Auslastungsanzeige verwenden. Zahlungsbelege bewahren wir auf, solange das Gesetz es verlangt.</p>
        <h2>Bezahlung mit Stripe</h2>
        <p>Online-Zahlungen wickeln wir über Stripe Payments Europe Ltd. (Irland, EU) ab. Zum Bezahlen werdet ihr auf eine Zahlungsseite von Stripe weitergeleitet; eure Karten- und Kontodaten gibt ihr dort direkt bei Stripe ein, wir erhalten sie nicht. Wir übermitteln an Stripe den Betrag, eine Beschreibung der Reservierung und eure E-Mail-Adresse (Art. 6 Abs. 1 lit. b DSGVO). Stripe kann Daten auch in den USA verarbeiten; dafür gelten das EU-US Data Privacy Framework und Standardvertragsklauseln. Details: <a href="https://stripe.com/at/privacy" rel="noopener">stripe.com/at/privacy</a>.</p>
        <h2>Live-Auslastung</h2>
        <p>Die Live-Auslastung auf unserer Website zeigt nur, wie viele Sitzplätze pro Bereich belegt sind. Sie enthält keine Namen oder sonstigen Angaben zu einzelnen Gästen.</p>
        <h2>Eure Rechte</h2>
        <p>Ihr habt das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch. Wenn ihr glaubt, dass die Verarbeitung eurer Daten gegen das Datenschutzrecht verstößt, könnt ihr euch bei der österreichischen Datenschutzbehörde beschweren: <a href="https://www.dsb.gv.at" rel="noopener">dsb.gv.at</a></p>
      </div>
    </LegalShell>
  );
}
