import type { Metadata } from "next";
import { notFound } from "next/navigation";
import LegalShell from "@/components/LegalShell";
import CancelButton from "@/components/booking/CancelButton";
import { FREE_CANCEL_HOURS, HOLD_MINUTES, canGuestCancel, getArea, getBooking, getBookingById, markPaid } from "@/lib/booking/core";
import { euro, sendConfirmation } from "@/lib/booking/mail";
import { qrSvg } from "@/lib/booking/qr";
import { getCheckout, stripeEnabled } from "@/lib/booking/stripe";
import { dateText, timeText } from "@/lib/booking/time";
import { SITE, SITE_URL } from "@/lib/site";
import "@/app/booking.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Eure Reservierung", robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ session_id?: string }> };

export default async function Page({ params, searchParams }: Props) {
  const { token } = await params;
  let b = getBooking(token);
  if (!b) notFound();

  // Rückkehr von Stripe: Zahlung direkt prüfen, falls der Webhook noch nicht da war
  const { session_id } = await searchParams;
  if (!b.paid && stripeEnabled() && session_id && session_id === b.stripe_session) {
    try {
      const s = await getCheckout(session_id);
      if (s.payment_status === "paid" && markPaid(s.id, s.payment_intent)) {
        b = getBookingById(b.id)!;
        await sendConfirmation(b, SITE_URL);
      }
    } catch (err) {
      console.error("[reservierung] Zahlung konnte nicht geprüft werden:", err instanceof Error ? err.message : err);
    }
  }

  const area = getArea(b.area_id);
  const url = `${SITE_URL}/reservierung/${b.token}`;
  const svg = await qrSvg(url);
  const people = `${b.adults} ${b.adults === 1 ? "Erwachsener" : "Erwachsene"}${b.kids ? `, ${b.kids} ${b.kids === 1 ? "Kind" : "Kinder"}` : ""}`;

  const state = {
    pending: { cls: "warn", t: "Zahlung noch offen", p: "Sobald die Zahlung bei uns angekommen ist, ist der Platz fest für euch reserviert. Das dauert meist nur Sekunden: Seite neu laden." },
    confirmed: { cls: "", t: "Reservierung bestätigt", p: `Zeigt beim Ankommen diesen QR-Code oder sagt einfach euren Namen. Euer Platz wird ${HOLD_MINUTES} Minuten gehalten.` },
    seated: { cls: "", t: "Ihr seid eingecheckt", p: "Viel Spaß bei uns!" },
    left: { cls: "", t: "Danke für euren Besuch", p: "Wir hoffen, es hat euch gefallen." },
    cancelled: { cls: "bad", t: "Storniert", p: b.refunded ? "Das Geld wird auf euer Zahlungsmittel zurückgebucht (dauert ein paar Tage)." : "Diese Reservierung ist nicht mehr gültig." },
    expired: { cls: "bad", t: "Nicht abgeschlossen", p: "Die Bezahlung wurde nicht abgeschlossen, daher ist nichts reserviert. Ihr könnt gerne neu reservieren." },
    noshow: { cls: "bad", t: "Nicht erschienen", p: "Zu dieser Reservierung seid ihr nicht gekommen." },
  }[b.status];

  return (
    <LegalShell>
      <span className={`state ${state.cls}`}>{state.t}</span>
      <h1 style={{ marginTop: "1rem" }}>{dateText(b.start_at)}, {timeText(b.start_at)} Uhr</h1>
      <p className="lead">{state.p}</p>

      {(b.status === "confirmed" || b.status === "pending" || b.status === "seated") && (
        <div style={{ textAlign: "center" }}>
          <div className="ticket-qr" role="img" aria-label="QR-Code eurer Reservierung" dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="code" aria-label={`Code ${b.code.split("").join(" ")}`}>{b.code}</p>
        </div>
      )}

      <div className="bk-sum" style={{ marginTop: "1.5rem" }}>
        <dl>
          <dt>Name</dt><dd>{b.name}</dd>
          <dt>Bereich</dt><dd>{area?.name ?? "–"}</dd>
          <dt>Personen</dt><dd>{people}</dd>
          {b.price_cents > 0 && <><dt>{b.paid ? "Eintritt bezahlt" : "Eintritt vor Ort"}</dt><dd>{euro(b.price_cents)}</dd></>}
        </dl>
      </div>

      {canGuestCancel(b) ? (
        <div style={{ marginTop: "1.5rem" }}>
          <p style={{ marginBottom: ".8rem" }}>{b.price_cents > 0 ? `Doch keine Zeit? Bis ${FREE_CANCEL_HOURS} Stunden vorher könnt ihr kostenlos stornieren${b.paid ? ", das Geld kommt zurück" : ""}.` : "Doch keine Zeit? Dann storniert bitte hier, damit andere den Platz bekommen."}</p>
          <CancelButton token={b.token} />
        </div>
      ) : b.status === "confirmed" ? (
        <p style={{ marginTop: "1.5rem" }}>Änderungen oder Fragen? Ruft uns an: <a href={`tel:${SITE.phone}`}>{SITE.phoneDisplay}</a></p>
      ) : b.status === "expired" || b.status === "cancelled" ? (
        <p style={{ marginTop: "1.5rem" }}><a href="/reservieren">Neu reservieren</a></p>
      ) : null}
    </LegalShell>
  );
}
