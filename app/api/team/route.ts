import { NextResponse } from "next/server";
import { isTeam } from "@/lib/booking/auth";
import {
  BookingError, MAX_PEOPLE, checkIn, findByCode, getBookingById, leave, move, noShow, setCancelled, suggest, teamState, walkIn, type Alloc,
} from "@/lib/booking/core";
import { clean, fail, int, sameOrigin } from "@/lib/booking/guard";
import { refund } from "@/lib/booking/stripe";
import { hhmm, vienna } from "@/lib/booking/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isTeam())) return fail("Bitte anmelden.", 401);
  return NextResponse.json(teamState(), { headers: { "Cache-Control": "no-store" } });
}

const allocOf = (v: unknown): Alloc[] | null =>
  Array.isArray(v) ? v.map((a) => ({ tableId: int(a?.tableId, 0, 1e9), seats: int(a?.seats, 0, 50) })).filter((a) => a.tableId && a.seats) : null;

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Ungültige Herkunft.", 403);
  if (!(await isTeam())) return fail("Bitte anmelden.", 401);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = int(body.id, 0, 1e12);

  try {
    switch (body.action) {
      case "lookup": { // QR gescannt oder Code eingetippt
        const b = findByCode(clean(body.code, 300));
        if (!b) return fail("Keine Reservierung für heute gefunden.", 404);
        return NextResponse.json({ booking: { id: b.id, name: b.name, code: b.code, status: b.status, areaId: b.area_id, adults: b.adults, kids: b.kids, seats: b.seats, paid: !!b.paid, price: b.price_cents, time: hhmm(vienna(b.start_at).minutes), date: vienna(b.start_at).date } });
      }
      case "suggest":
        return NextResponse.json({ alloc: suggest(int(body.areaId, 0, 1e9), int(body.seats, 1, 50)) });
      case "checkin":
        checkIn(id, allocOf(body.alloc));
        break;
      case "walkin":
        walkIn({ areaId: int(body.areaId, 0, 1e9), adults: int(body.adults, 0, MAX_PEOPLE * 2), kids: int(body.kids, 0, MAX_PEOPLE * 2), name: clean(body.name, 80), alloc: allocOf(body.alloc) });
        break;
      case "move":
        move(id, allocOf(body.alloc) ?? []);
        break;
      case "leave":
        leave(id);
        break;
      case "noshow":
        noShow(id);
        break;
      case "cancel": {
        const b = getBookingById(id);
        if (!b) return fail("Nicht gefunden.", 404);
        let refunded = false;
        if (body.refund === true && b.paid && b.stripe_payment && !b.refunded) {
          await refund(b.stripe_payment);
          refunded = true;
        }
        setCancelled(id, refunded);
        break;
      }
      default:
        return fail("Unbekannte Aktion.");
    }
  } catch (e) {
    if (e instanceof BookingError) return fail(e.message, e.status);
    console.error("[team]", e);
    return fail("Das hat nicht geklappt.", 500);
  }
  return NextResponse.json(teamState());
}
