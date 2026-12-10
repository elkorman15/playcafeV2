import { NextResponse } from "next/server";
import { availability, bookingRange, getArea, listAreas, MAX_PEOPLE, priceCents, seatsNeeded } from "@/lib/booking/core";
import { int } from "@/lib/booking/guard";
import { stripeEnabled } from "@/lib/booking/stripe";
import { OPENING, isDate } from "@/lib/booking/time";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { headers: { "Cache-Control": "no-store" } };

// Ohne Parameter: Bereiche und buchbarer Zeitraum. Mit area + date: freie Uhrzeiten für die Gruppe.
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const areaId = int(q.get("area"), 0, 1e9);
  const date = q.get("date");

  if (!areaId || !isDate(date)) {
    return NextResponse.json({
      ...bookingRange(),
      openDays: OPENING.days,
      payOnline: stripeEnabled(),
      maxPeople: MAX_PEOPLE,
      areas: listAreas().filter((a) => a.bookable && a.capacity > 0).map((a) => ({
        id: a.id, name: a.name, subtitle: a.subtitle, stay: a.stay_minutes, entry: !!a.entry, kidOptional: !!a.kid_optional, kidsNeedSeat: !!a.kids_need_seat, capacity: a.capacity,
        maxTable: Math.max(0, ...a.tables.map((t) => t.seats)),
      })),
    }, noStore);
  }

  const area = getArea(areaId);
  if (!area || !area.bookable) return NextResponse.json({ error: "Bereich nicht gefunden." }, { status: 404 });
  const adults = int(q.get("adults"), 1, MAX_PEOPLE);
  const kids = int(q.get("kids"), 0, MAX_PEOPLE);
  const seats = seatsNeeded(area, adults, kids);
  const { first, last } = bookingRange();
  const slots = date < first || date > last ? [] : availability(area, date, seats).map(({ time, free, ok, blocked }) => ({ time, free, ok, blocked }));
  return NextResponse.json({ seats, price: priceCents(area, adults, kids), slots }, noStore);
}
