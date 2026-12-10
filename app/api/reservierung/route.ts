import { NextResponse } from "next/server";
import { BookingError, MAX_PEOPLE, createOnlineBooking, setCancelled, setStripeSession } from "@/lib/booking/core";
import { baseUrl, clean, fail, int, limited, sameOrigin } from "@/lib/booking/guard";
import { bookingUrl, euro, sendConfirmation } from "@/lib/booking/mail";
import { createCheckout, stripeEnabled } from "@/lib/booking/stripe";
import { dateText, isDate, timeText } from "@/lib/booking/time";
import { isValidEmail } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Ungültige Herkunft.", 403);
  if (limited(req, "booking", 8, 10 * 60_000)) return fail("Zu viele Versuche. Bitte in ein paar Minuten noch einmal.", 429);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return fail("Ungültige Anfrage."); }
  if (clean(body.website, 200)) return NextResponse.json({ ok: true }); // Honeypot

  const name = clean(body.name, 120);
  const email = clean(body.email, 200);
  const phone = clean(body.phone, 40);
  const date = clean(body.date, 10);
  const time = clean(body.time, 5);
  if (!name) return NextResponse.json({ error: "Bitte euren Namen eingeben.", field: "name" }, { status: 400 });
  if (!isValidEmail(email)) return NextResponse.json({ error: "Bitte eine gültige E-Mail-Adresse eingeben.", field: "email" }, { status: 400 });
  if (!isDate(date) || !/^\d{2}:\d{2}$/.test(time)) return fail("Bitte Datum und Uhrzeit wählen.");
  if (body.consent !== true) return NextResponse.json({ error: "Bitte die Bedingungen bestätigen.", field: "consent" }, { status: 400 });

  const payOnline = stripeEnabled();
  let booking;
  try {
    booking = createOnlineBooking({
      areaId: int(body.area, 0, 1e9), date, time, name, email, phone, note: clean(body.note, 500),
      adults: int(body.adults, 0, MAX_PEOPLE), kids: int(body.kids, 0, MAX_PEOPLE), payOnline,
    });
  } catch (e) {
    if (e instanceof BookingError) return fail(e.message, e.status);
    throw e;
  }

  const base = baseUrl(req);
  const own = bookingUrl(base, booking);

  if (booking.status === "pending") {
    try {
      const session = await createCheckout({
        bookingId: booking.id,
        amountCents: booking.price_cents,
        title: "Reservierung BiBi's playcafé",
        description: `${dateText(booking.start_at)}, ${timeText(booking.start_at)} Uhr · ${booking.adults + booking.kids} Personen · ${euro(booking.price_cents)}`,
        email,
        successUrl: `${own}?bezahlt=1&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${base}/reservieren?abgebrochen=1`,
      });
      setStripeSession(booking.id, session.id);
      return NextResponse.json({ redirect: session.url });
    } catch (err) {
      console.error("[reservierung] Stripe-Fehler:", err instanceof Error ? err.message : err);
      setCancelled(booking.id, false);
      return fail("Die Bezahlung ist gerade nicht erreichbar. Bitte versucht es später noch einmal oder ruft uns an.", 502);
    }
  }

  await sendConfirmation(booking, base);
  return NextResponse.json({ redirect: own });
}
