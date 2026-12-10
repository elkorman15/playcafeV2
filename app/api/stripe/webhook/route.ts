import { NextResponse } from "next/server";
import { getBookingById, markExpired, markPaid } from "@/lib/booking/core";
import { sendConfirmation } from "@/lib/booking/mail";
import { verifyWebhook } from "@/lib/booking/stripe";
import { SITE_URL } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Stripe meldet hier, dass bezahlt wurde (oder die Zahlungsseite abgelaufen ist).
// Im Stripe-Dashboard als Endpunkt eintragen: https://<domain>/api/stripe/webhook
// Ereignisse: checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.expired
export async function POST(req: Request) {
  const body = await req.text();
  if (!verifyWebhook(body, req.headers.get("stripe-signature"))) return NextResponse.json({ error: "Signatur ungültig" }, { status: 400 });

  const event = JSON.parse(body) as { type: string; data: { object: { id: string; payment_status?: string; payment_intent?: string | null; metadata?: { booking?: string } } } };
  const s = event.data.object;

  if ((event.type === "checkout.session.completed" && s.payment_status === "paid") || event.type === "checkout.session.async_payment_succeeded") {
    if (markPaid(s.id, s.payment_intent ?? null)) {
      const b = getBookingById(Number(s.metadata?.booking));
      if (b) await sendConfirmation(b, SITE_URL);
    }
  } else if (event.type === "checkout.session.expired") {
    markExpired(s.id);
  }
  return NextResponse.json({ received: true });
}
