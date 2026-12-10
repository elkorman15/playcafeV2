import { NextResponse } from "next/server";
import { isTeam } from "@/lib/booking/auth";
import { BookingError, listAreas, saveSetup, type AreaInput } from "@/lib/booking/core";
import { clean, fail, int, sameOrigin } from "@/lib/booking/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Bereiche und Tische bearbeiten (Team-App → Einrichtung).
export async function GET() {
  if (!(await isTeam())) return fail("Bitte anmelden.", 401);
  return NextResponse.json({ areas: listAreas(true) }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request) {
  if (!sameOrigin(req)) return fail("Ungültige Herkunft.", 403);
  if (!(await isTeam())) return fail("Bitte anmelden.", 401);
  const body = (await req.json().catch(() => ({}))) as { areas?: unknown[] };
  if (!Array.isArray(body.areas) || body.areas.length > 20) return fail("Ungültige Daten.");

  const list: AreaInput[] = [];
  for (const raw of body.areas as Record<string, unknown>[]) {
    const name = clean(raw.name, 60);
    if (!name) return fail("Jeder Bereich braucht einen Namen.");
    const tables = (Array.isArray(raw.tables) ? raw.tables : []).slice(0, 80).map((t: Record<string, unknown>) => ({
      id: int(t.id, 0, 1e9) || undefined,
      label: clean(t.label, 20),
      seats: int(t.seats, 1, 30),
      active: t.active === false ? 0 : 1,
    }));
    if (tables.some((t) => t.active && !t.label)) return fail(`Im Bereich „${name}“ hat ein Tisch keinen Namen.`);
    list.push({
      id: int(raw.id, 0, 1e9) || undefined,
      name,
      subtitle: clean(raw.subtitle, 80),
      stay_minutes: int(raw.stay_minutes, 30, 600),
      price_mode: raw.price_mode === "deposit" ? "deposit" : "entry",
      deposit_cents: int(raw.deposit_cents, 0, 100_00),
      kids_need_seat: raw.kids_need_seat ? 1 : 0,
      bookable: raw.bookable === false ? 0 : 1,
      active: raw.active === false ? 0 : 1,
      tables,
    });
  }

  try {
    saveSetup(list);
  } catch (e) {
    if (e instanceof BookingError) return fail(e.message, e.status);
    throw e;
  }
  return NextResponse.json({ areas: listAreas(true) });
}
