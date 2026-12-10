import { NextResponse } from "next/server";
import { isTeam } from "@/lib/booking/auth";
import { BookingError, addBlock, deleteBlock, listBlocks } from "@/lib/booking/core";
import { clean, fail, int, sameOrigin } from "@/lib/booking/guard";
import { isDate } from "@/lib/booking/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Sperrzeiten für Feiern, Kurse und Schließtage (Team-App → Sperrzeiten).
export async function GET() {
  if (!(await isTeam())) return fail("Bitte anmelden.", 401);
  return NextResponse.json({ blocks: listBlocks() }, { headers: { "Cache-Control": "no-store" } });
}

const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Ungültige Herkunft.", 403);
  if (!(await isTeam())) return fail("Bitte anmelden.", 401);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const date = clean(b.date, 10);
  const from = clean(b.from, 5);
  const to = clean(b.to, 5);
  const wholeDay = b.wholeDay === true;
  if (!isDate(date)) return fail("Bitte ein Datum wählen.");
  if (!wholeDay && (!isTime(from) || !isTime(to))) return fail("Bitte Start- und Endzeit eingeben.");
  try {
    const conflicts = addBlock({ date, from, to, wholeDay, areaId: int(b.areaId, 0, 1e9) || null, note: clean(b.note, 200) });
    return NextResponse.json({ blocks: listBlocks(), conflicts });
  } catch (e) {
    if (e instanceof BookingError) return fail(e.message, e.status);
    throw e;
  }
}

export async function DELETE(req: Request) {
  if (!sameOrigin(req)) return fail("Ungültige Herkunft.", 403);
  if (!(await isTeam())) return fail("Bitte anmelden.", 401);
  deleteBlock(int(new URL(req.url).searchParams.get("id"), 0, 1e12));
  return NextResponse.json({ blocks: listBlocks() });
}
