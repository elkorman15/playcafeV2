import { NextResponse } from "next/server";
import { canGuestCancel, getBooking, setCancelled } from "@/lib/booking/core";
import { fail, limited, sameOrigin } from "@/lib/booking/guard";
import { refund } from "@/lib/booking/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Gast storniert selbst (bis 24 h vorher). Bezahltes Geld geht automatisch zurück.
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  if (!sameOrigin(req)) return fail("Ungültige Herkunft.", 403);
  if (limited(req, "cancel", 10, 10 * 60_000)) return fail("Zu viele Versuche.", 429);
  const b = getBooking((await params).token);
  if (!b) return fail("Reservierung nicht gefunden.", 404);
  if (!canGuestCancel(b)) return fail("Online stornieren geht nur bis 24 Stunden vorher. Bitte ruft uns an.");

  let refunded = false;
  if (b.paid && b.stripe_payment) {
    try {
      await refund(b.stripe_payment);
      refunded = true;
    } catch (err) {
      console.error("[storno] Rückerstattung fehlgeschlagen:", err instanceof Error ? err.message : err);
      return fail("Die Rückerstattung hat nicht geklappt. Bitte ruft uns kurz an.", 502);
    }
  }
  setCancelled(b.id, refunded);
  return NextResponse.json({ ok: true, refunded });
}
