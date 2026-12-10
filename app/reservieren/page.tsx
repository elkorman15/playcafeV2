import type { Metadata } from "next";
import BookingFlow from "@/components/booking/BookingFlow";
import LegalShell from "@/components/LegalShell";

export const metadata: Metadata = {
  title: "Platz reservieren",
  description: "Tisch im Spielbereich, Babybereich, Café oder Arbeitsbereich von BiBi's playcafé online reservieren.",
  alternates: { canonical: "/reservieren" },
};

export default function Page() {
  return (
    <LegalShell>
      <h1>Platz reservieren</h1>
      <p style={{ color: "var(--muted)", marginBottom: "1.5rem" }}>Sichert euch einen Platz. Ihr bekommt sofort eine Bestätigung mit QR-Code per E-Mail.</p>
      <BookingFlow />
    </LegalShell>
  );
}
