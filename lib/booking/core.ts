import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { entryPrice } from "@/lib/site";
import { db, tx } from "./db";
import {
  BOOK_DAYS_AHEAD, HOUR, LAST_START_BEFORE_CLOSE, MIN, OPENING, SLOT_STEP,
  addDays, closingOf, fromVienna, hhmm, timeText, isOpenAt, isOpenDay, nextOpening, vienna,
} from "./time";
import { SITE } from "@/lib/site";

/* ────────────────────────────── Typen ────────────────────────────── */

export type Area = {
  id: number; name: string; subtitle: string; stay_minutes: number; entry: number;
  kids_need_seat: number; kid_optional: number; bookable: number; sort: number; active: number;
};
export type Table = { id: number; area_id: number; label: string; seats: number; sort: number; active: number };
export type Status = "pending" | "confirmed" | "seated" | "left" | "cancelled" | "expired" | "noshow";
export type Booking = {
  id: number; token: string; code: string; area_id: number; source: "online" | "walkin"; status: Status;
  start_at: number; seated_at: number | null; left_at: number | null; adults: number; kids: number; seats: number;
  name: string; email: string; phone: string; note: string; price_cents: number; paid: number;
  stripe_session: string | null; stripe_payment: string | null; refunded: number; mailed: number; created_at: number;
};
export type Alloc = { tableId: number; seats: number };

export class BookingError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/* ────────────────────────────── Regeln ────────────────────────────── */

export const HOLD_MINUTES = 15;        // so lange wird ein reservierter Platz nach Beginn gehalten
const PENDING_TTL = 35 * MIN;          // unbezahlte Buchung blockiert den Platz höchstens so lange
const STAY_EXTENSION = 15 * MIN;       // wer länger bleibt, zählt immer noch mind. 15 Min. weiter
export const FREE_CANCEL_HOURS = 24;   // kostenlos stornieren bis 24 h vorher
export const MAX_PEOPLE = 8;           // pro Online-Reservierung (größere Gruppen: Anfrage)
const KEEP_PERSONAL_DAYS = 30;         // danach werden Name, E-Mail, Telefon gelöscht

/* ────────────────────────────── Bereiche & Tische ────────────────────────────── */

export function listAreas(all = false): (Area & { tables: Table[]; capacity: number })[] {
  const d = db();
  const areas = d.prepare(`SELECT * FROM areas ${all ? "" : "WHERE active = 1"} ORDER BY sort, id`).all() as Area[];
  const tables = d.prepare(`SELECT * FROM tables ${all ? "" : "WHERE active = 1"} ORDER BY sort, id`).all() as Table[];
  return areas.map((a) => {
    const t = tables.filter((x) => x.area_id === a.id);
    return { ...a, tables: t, capacity: t.filter((x) => x.active).reduce((s, x) => s + x.seats, 0) };
  });
}

export function getArea(id: number) {
  return listAreas().find((a) => a.id === id);
}

export const seatsNeeded = (a: Area, adults: number, kids: number) => Math.max(1, adults + (a.kids_need_seat ? kids : 0));

/** Online wird nur der Eintritt bezahlt. Bereiche ohne Eintritt (Café, Arbeiten) sind kostenlos reservierbar. */
export function priceCents(a: Area, adults: number, kids: number) {
  if (!a.entry || (kids < 1 && !a.kid_optional)) return 0;
  return entryPrice(kids, adults) * 100; // ohne Kind: Erwachsenen-Eintritt
}

/* ────────────────────────────── Belegung berechnen ────────────────────────────── */

type Interval = { from: number; to: number; seats: number };

// Belegung eines Bereichs als Zeitintervalle. Wer sitzt, bleibt mindestens die übliche Dauer
// und, wenn er schon länger da ist, immer noch 15 Minuten ab jetzt (keine feste Endzeit).
function intervals(area: Area, now: number): Interval[] {
  const stay = area.stay_minutes * MIN;
  const rows = db().prepare(
    `SELECT b.status, b.start_at, b.seated_at, b.created_at, b.seats,
            (SELECT COALESCE(SUM(s.seats), 0) FROM seatings s WHERE s.booking_id = b.id) AS seated_seats
       FROM bookings b
      WHERE b.area_id = ? AND b.status IN ('pending', 'confirmed', 'seated')`,
  ).all(area.id) as { status: Status; start_at: number; seated_at: number | null; created_at: number; seats: number; seated_seats: number }[];

  const out: Interval[] = [];
  for (const r of rows) {
    if (r.status === "seated" && r.seated_at) {
      out.push({ from: r.seated_at, to: Math.max(r.seated_at + stay, now + STAY_EXTENSION), seats: r.seated_seats || r.seats });
    } else if (r.status === "confirmed") {
      if (now > r.start_at + HOLD_MINUTES * MIN) continue; // nicht gekommen: Platz wieder frei
      out.push({ from: r.start_at, to: r.start_at + stay, seats: r.seats });
    } else if (r.status === "pending") {
      if (now - r.created_at > PENDING_TTL) continue;
      out.push({ from: r.start_at, to: r.start_at + stay, seats: r.seats });
    }
  }
  return out;
}

/** Höchste Belegung (Plätze) im Zeitraum [from, to). */
function peak(list: Interval[], from: number, to: number) {
  const points = [from, ...list.map((i) => i.from).filter((t) => t > from && t < to)];
  let max = 0;
  for (const p of points) {
    const sum = list.reduce((s, i) => (i.from <= p && i.to > p ? s + i.seats : s), 0);
    if (sum > max) max = sum;
  }
  return max;
}

/** Freie Zeitfenster eines Tages für eine Gruppe. */
export function availability(area: Area & { capacity: number }, date: string, seats: number, now = Date.now()) {
  if (!isOpenDay(date)) return [];
  const list = intervals(area, now);
  const close = closingOf(date);
  const day = blocksFor(area.id, fromVienna(date, 0), fromVienna(addDays(date, 1), 0));
  const slots: { time: string; start: number; free: number; ok: boolean; blocked: boolean }[] = [];
  for (let m = OPENING.from; m <= OPENING.to - LAST_START_BEFORE_CLOSE; m += SLOT_STEP) {
    const start = fromVienna(date, m);
    if (start < now - 5 * MIN) continue;
    const end = Math.min(start + area.stay_minutes * MIN, close);
    // Gesperrt, wenn die Sperrzeit in den geplanten Aufenthalt fällt
    const blocked = day.some((b) => b.start_at < end && b.end_at > start);
    const free = blocked ? 0 : Math.max(0, area.capacity - peak(list, start, end));
    slots.push({ time: hhmm(m), start, free, ok: !blocked && free >= seats, blocked });
  }
  return slots;
}

/* ────────────────────────────── Sperrzeiten ────────────────────────────── */

export type Block = { id: number; area_id: number | null; start_at: number; end_at: number; note: string; created_at: number };

/** Sperrzeiten, die einen Bereich im Zeitraum betreffen (eigene und die für den ganzen Raum). */
export function blocksFor(areaId: number | null, from: number, to: number) {
  return db().prepare(
    `SELECT * FROM blocks WHERE start_at < ? AND end_at > ? ${areaId === null ? "" : "AND (area_id IS NULL OR area_id = ?)"} ORDER BY start_at`,
  ).all(...(areaId === null ? [to, from] : [to, from, areaId])) as Block[];
}

export function listBlocks(now = Date.now()) {
  const today = fromVienna(vienna(now).date, 0);
  return (db().prepare("SELECT * FROM blocks WHERE end_at > ? ORDER BY start_at").all(today) as Block[]).map((b) => ({
    id: b.id, areaId: b.area_id, start: b.start_at, end: b.end_at, note: b.note,
    date: vienna(b.start_at).date, from: timeText(b.start_at), to: timeText(b.end_at),
    wholeDay: vienna(b.start_at).minutes === 0 && b.end_at - b.start_at >= 23 * HOUR,
    conflicts: bookingsIn(b.area_id, b.start_at, b.end_at).length,
  }));
}

/** Bezahlte oder offene Reservierungen, die in eine Sperrzeit fallen (die muss das Team klären). */
function bookingsIn(areaId: number | null, from: number, to: number) {
  return db().prepare(
    `SELECT b.* FROM bookings b JOIN areas a ON a.id = b.area_id
      WHERE b.status IN ('pending', 'confirmed') AND b.start_at < ? AND b.start_at + a.stay_minutes * 60000 > ?
      ${areaId === null ? "" : "AND b.area_id = ?"} ORDER BY b.start_at`,
  ).all(...(areaId === null ? [to, from] : [to, from, areaId])) as Booking[];
}

export function addBlock(input: { date: string; from: string; to: string; wholeDay: boolean; areaId: number | null; note: string }, now = Date.now()) {
  const toMin = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  const start = input.wholeDay ? fromVienna(input.date, 0) : fromVienna(input.date, toMin(input.from));
  const end = input.wholeDay ? fromVienna(addDays(input.date, 1), 0) : fromVienna(input.date, toMin(input.to));
  if (end <= start) throw new BookingError("Die Endzeit muss nach der Startzeit liegen.");
  if (end < now) throw new BookingError("Diese Zeit liegt in der Vergangenheit.");
  if (input.areaId !== null && !getArea(input.areaId)) throw new BookingError("Bereich nicht gefunden.");
  db().prepare("INSERT INTO blocks (area_id, start_at, end_at, note, created_at) VALUES (?, ?, ?, ?, ?)").run(input.areaId, start, end, input.note, now);
  return bookingsIn(input.areaId, start, end).map((b) => ({ name: b.name, phone: b.phone, email: b.email, time: timeText(b.start_at), date: vienna(b.start_at).date, code: b.code }));
}

export function deleteBlock(id: number) {
  db().prepare("DELETE FROM blocks WHERE id = ?").run(id);
}

/** Erster buchbarer Tag: heute, frühestens ab Eröffnung. */
export function bookingRange(now = Date.now()) {
  const today = vienna(now).date;
  const opening = vienna(Date.parse(SITE.openingDate)).date;
  const first = opening > today ? opening : today;
  return { first, last: addDays(first, BOOK_DAYS_AHEAD) };
}

/** Sitzende Gäste pro Tisch (nur Gruppen, die gerade da sind). */
function seatedByTable() {
  return db().prepare(
    `SELECT s.table_id, s.seats, b.id AS booking_id, b.name, b.code, b.adults, b.kids, b.seated_at, b.area_id, b.source
       FROM seatings s JOIN bookings b ON b.id = s.booking_id
      WHERE b.status = 'seated'`,
  ).all() as { table_id: number; seats: number; booking_id: number; name: string; code: string; adults: number; kids: number; seated_at: number; area_id: number; source: string }[];
}

/** Öffentliche Live-Auslastung: nur Zahlen pro Bereich, keine Namen. */
export function liveStatus(now = Date.now()) {
  maintenance(now);
  const open = isOpenAt(now);
  const seated = seatedByTable();
  const areas = listAreas();

  // Prognose: 3 Stundenblöcke ab der aktuellen Stunde (oder ab der nächsten Öffnung)
  const base = open ? now : nextOpening(now);
  const v = vienna(base);
  const blocks: { from: number; to: number; label: string }[] = [];
  for (let h = Math.floor(v.minutes / 60); blocks.length < 3 && h * 60 < OPENING.to; h++) {
    blocks.push({ from: fromVienna(v.date, h * 60), to: fromVienna(v.date, (h + 1) * 60), label: `${hhmm(h * 60)}–${hhmm((h + 1) * 60)}` });
  }

  return {
    open,
    updatedAt: now,
    nextOpen: open ? null : base,
    areas: areas.map((a) => {
      const here = seated.filter((s) => s.area_id === a.id);
      const used = here.reduce((s, x) => s + x.seats, 0);
      const usedTables = new Set(here.map((x) => x.table_id));
      const list = intervals(a, now);
      const pct = (n: number) => (a.capacity ? Math.min(100, Math.round((n / a.capacity) * 100)) : 0);
      // Sperrzeiten heute (Website zeigt nur die Uhrzeit, nie die interne Notiz)
      const today = blocksFor(a.id, Math.min(now, base), fromVienna(addDays(v.date, 1), 0));
      const current = today.find((b) => b.start_at <= now && b.end_at > now);
      const upcoming = today.filter((b) => b.start_at > now).map((b) => ({ from: timeText(b.start_at), to: b.end_at >= closingOf(vienna(b.start_at).date) ? null : timeText(b.end_at) }));
      return {
        id: a.id,
        name: a.name,
        subtitle: a.subtitle,
        bookable: !!a.bookable,
        capacity: a.capacity,
        used: open ? used : 0,
        percent: open ? pct(used) : 0,
        freeSeats: open ? Math.max(0, a.capacity - used) : a.capacity,
        freeTables: a.tables.filter((t) => !usedTables.has(t.id)).length,
        tables: a.tables.length,
        forecast: blocks.map((b) => ({
          label: b.label,
          percent: pct(peak(list, Math.max(b.from, now), b.to)),
          blocked: today.some((x) => x.start_at < b.to && x.end_at > Math.max(b.from, now)),
        })),
        blockedNow: open && !!current,
        blockedUntil: current && current.end_at < closingOf(v.date) ? timeText(current.end_at) : null,
        upcomingBlocks: upcoming,
      };
    }),
  };
}

/* ────────────────────────────── Tische zuweisen ────────────────────────────── */

/** Freie Plätze pro Tisch eines Bereichs. */
export function freeByTable(areaId: number) {
  const area = getArea(areaId);
  if (!area) return [];
  const seated = seatedByTable();
  return area.tables.map((t) => {
    const used = seated.filter((s) => s.table_id === t.id).reduce((s, x) => s + x.seats, 0);
    return { tableId: t.id, label: t.label, seats: t.seats, used, free: Math.max(0, t.seats - used) };
  });
}

/** Vorschlag: zuerst ein leerer Tisch, der genau passt; sonst ein Tisch mit genug freien Plätzen; sonst verteilen. */
export function suggest(areaId: number, seats: number): Alloc[] {
  const tables = freeByTable(areaId);
  const empty = tables.filter((t) => t.used === 0 && t.seats >= seats).sort((a, b) => a.seats - b.seats);
  if (empty[0]) return [{ tableId: empty[0].tableId, seats }];
  const shared = tables.filter((t) => t.free >= seats).sort((a, b) => a.free - b.free);
  if (shared[0]) return [{ tableId: shared[0].tableId, seats }];
  const out: Alloc[] = [];
  let left = seats;
  for (const t of [...tables].sort((a, b) => b.free - a.free)) {
    if (left <= 0 || t.free <= 0) continue;
    const n = Math.min(t.free, left);
    out.push({ tableId: t.tableId, seats: n });
    left -= n;
  }
  return left > 0 ? [] : out;
}

function seat(booking: Booking, alloc: Alloc[], now: number) {
  const d = db();
  const free = freeByTable(booking.area_id);
  const total = alloc.reduce((s, a) => s + a.seats, 0);
  if (!alloc.length || total < 1) throw new BookingError("Bitte einen Tisch wählen.");
  for (const a of alloc) {
    const t = free.find((f) => f.tableId === a.tableId);
    if (!t) throw new BookingError("Dieser Tisch gehört nicht zu dem Bereich.");
    if (a.seats < 1 || a.seats > t.free) throw new BookingError(`Am Tisch ${t.label} sind nur noch ${t.free} Plätze frei.`, 409);
  }
  d.prepare("DELETE FROM seatings WHERE booking_id = ?").run(booking.id);
  const ins = d.prepare("INSERT INTO seatings (booking_id, table_id, seats) VALUES (?, ?, ?)");
  for (const a of alloc) ins.run(booking.id, a.tableId, a.seats);
  d.prepare("UPDATE bookings SET status = 'seated', seated_at = COALESCE(seated_at, ?), seats = ? WHERE id = ?").run(now, total, booking.id);
}

/* ────────────────────────────── Buchungen ────────────────────────────── */

const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const shortCode = () => Array.from({ length: 4 }, () => ALPHA[randomInt(ALPHA.length)]).join("");
const newToken = () => randomBytes(18).toString("base64url");

export const getBooking = (token: string) =>
  (db().prepare("SELECT * FROM bookings WHERE token = ?").get(token) as Booking | undefined);
export const getBookingById = (id: number) =>
  (db().prepare("SELECT * FROM bookings WHERE id = ?").get(id) as Booking | undefined);

export function createOnlineBooking(input: {
  areaId: number; date: string; time: string; adults: number; kids: number; name: string; email: string; phone: string; note: string; payOnline: boolean;
}, now = Date.now()) {
  const area = getArea(input.areaId);
  if (!area || !area.bookable) throw new BookingError("Diesen Bereich kann man gerade nicht reservieren.");
  const { first, last } = bookingRange(now);
  if (input.date < first || input.date > last) throw new BookingError("Bitte ein Datum in den nächsten 30 Tagen wählen.");
  if (!isOpenDay(input.date)) throw new BookingError("An diesem Tag haben wir geschlossen.");
  if (input.adults < 1) throw new BookingError("Mindestens ein Erwachsener kommt mit.");
  if (input.adults + input.kids > MAX_PEOPLE) throw new BookingError(`Online geht es bis ${MAX_PEOPLE} Personen. Für größere Gruppen schickt uns bitte eine Anfrage.`);
  if (area.entry && !area.kid_optional && input.kids < 1) throw new BookingError("Für diesen Bereich bitte mindestens ein Kind angeben.");

  const seats = seatsNeeded(area, input.adults, input.kids);
  const price = priceCents(area, input.adults, input.kids);

  return tx(() => {
    const slot = availability(area, input.date, seats, now).find((s) => s.time === input.time);
    if (!slot) throw new BookingError("Diese Uhrzeit ist nicht buchbar.");
    if (!slot.ok) throw new BookingError("Diese Uhrzeit ist leider gerade ausgebucht. Bitte eine andere wählen.", 409);
    const pending = input.payOnline && price > 0;
    const token = newToken();
    db().prepare(
      `INSERT INTO bookings (token, code, area_id, source, status, start_at, adults, kids, seats, name, email, phone, note, price_cents, created_at)
       VALUES (?, ?, ?, 'online', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(token, shortCode(), area.id, pending ? "pending" : "confirmed", slot.start, input.adults, input.kids, seats,
      input.name, input.email, input.phone, input.note, price, now);
    return getBooking(token)!;
  });
}

export function setStripeSession(id: number, session: string) {
  db().prepare("UPDATE bookings SET stripe_session = ? WHERE id = ?").run(session, id);
}

/** Zahlung bestätigt (Webhook oder Rückkehr von Stripe). Gibt true zurück, wenn sich etwas geändert hat. */
export function markPaid(sessionId: string, paymentIntent: string | null) {
  const r = db().prepare(
    `UPDATE bookings SET paid = 1, stripe_payment = ?, status = CASE WHEN status IN ('pending', 'expired') THEN 'confirmed' ELSE status END
      WHERE stripe_session = ? AND paid = 0`,
  ).run(paymentIntent, sessionId);
  return r.changes > 0;
}

export function markExpired(sessionId: string) {
  db().prepare("UPDATE bookings SET status = 'expired' WHERE stripe_session = ? AND status = 'pending'").run(sessionId);
}

export function markMailed(id: number) {
  db().prepare("UPDATE bookings SET mailed = 1 WHERE id = ?").run(id);
}

/** Bezahlte Reservierungen bis 24 h vorher, kostenlose bis zur reservierten Uhrzeit. */
export function canGuestCancel(b: Booking, now = Date.now()) {
  if (b.status !== "confirmed" && b.status !== "pending") return false;
  return b.start_at - now >= (b.price_cents > 0 ? FREE_CANCEL_HOURS * HOUR : 0);
}

export function setCancelled(id: number, refunded: boolean) {
  db().prepare("UPDATE bookings SET status = 'cancelled', refunded = ? WHERE id = ?").run(refunded ? 1 : 0, id);
  db().prepare("DELETE FROM seatings WHERE booking_id = ?").run(id);
}

/* ────────────────────────────── Team-Aktionen ────────────────────────────── */

export function teamState(now = Date.now()) {
  maintenance(now);
  const today = vienna(now).date;
  const from = fromVienna(today, 0);
  const to = fromVienna(addDays(today, 1), 0);
  const seated = seatedByTable();
  const bookings = db().prepare(
    `SELECT * FROM bookings WHERE (start_at >= ? AND start_at < ? AND status NOT IN ('expired')) OR status = 'seated' ORDER BY start_at`,
  ).all(from, to) as Booking[];
  const tablesOf = db().prepare("SELECT s.booking_id, t.label FROM seatings s JOIN tables t ON t.id = s.table_id").all() as { booking_id: number; label: string }[];

  return {
    now,
    open: isOpenAt(now),
    holdMinutes: HOLD_MINUTES,
    blocks: listBlocks(now).filter((b) => b.start < to),
    areas: listAreas().map((a) => ({
      id: a.id, name: a.name, subtitle: a.subtitle, stay: a.stay_minutes, capacity: a.capacity, kidsNeedSeat: !!a.kids_need_seat,
      used: seated.filter((s) => s.area_id === a.id).reduce((s, x) => s + x.seats, 0),
      tables: a.tables.map((t) => ({
        id: t.id, label: t.label, seats: t.seats,
        groups: seated.filter((s) => s.table_id === t.id).map((s) => ({
          bookingId: s.booking_id, name: s.name || (s.source === "walkin" ? "Ohne Reservierung" : "Gast"), code: s.code,
          seats: s.seats, adults: s.adults, kids: s.kids, since: s.seated_at, overdue: now - s.seated_at > a.stay_minutes * MIN,
        })),
      })),
    })),
    bookings: bookings.map((b) => ({
      id: b.id, code: b.code, areaId: b.area_id, source: b.source, status: b.status, start: b.start_at, time: hhmm(vienna(b.start_at).minutes),
      name: b.name, phone: b.phone, note: b.note, adults: b.adults, kids: b.kids, seats: b.seats, paid: !!b.paid, price: b.price_cents,
      late: b.status === "confirmed" && now > b.start_at + HOLD_MINUTES * MIN,
      tables: tablesOf.filter((t) => t.booking_id === b.id).map((t) => t.label),
    })),
  };
}

export function findByCode(text: string) {
  const t = text.trim();
  // QR enthält den Link …/reservierung/<token>; man kann auch den 4-stelligen Code eintippen
  const token = t.match(/reservierung\/([A-Za-z0-9_-]{16,})/)?.[1] ?? (/^[A-Za-z0-9_-]{20,}$/.test(t) ? t : null);
  if (token) return getBooking(token);
  const today = vienna(Date.now()).date;
  return db().prepare(
    "SELECT * FROM bookings WHERE code = ? AND start_at >= ? AND start_at < ? ORDER BY start_at LIMIT 1",
  ).get(t.toUpperCase(), fromVienna(today, 0), fromVienna(addDays(today, 1), 0)) as Booking | undefined;
}

export function checkIn(id: number, alloc: Alloc[] | null, now = Date.now()) {
  return tx(() => {
    const b = getBookingById(id);
    if (!b) throw new BookingError("Reservierung nicht gefunden.", 404);
    if (!["confirmed", "pending", "noshow"].includes(b.status)) throw new BookingError("Diese Reservierung ist nicht mehr offen.");
    seat(b, alloc?.length ? alloc : suggest(b.area_id, b.seats), now);
  });
}

export function walkIn(input: { areaId: number; adults: number; kids: number; name: string; alloc: Alloc[] | null }, now = Date.now()) {
  const area = getArea(input.areaId);
  if (!area) throw new BookingError("Bereich nicht gefunden.", 404);
  const seats = seatsNeeded(area, input.adults, input.kids);
  return tx(() => {
    const token = newToken();
    db().prepare(
      `INSERT INTO bookings (token, code, area_id, source, status, start_at, adults, kids, seats, name, created_at)
       VALUES (?, ?, ?, 'walkin', 'confirmed', ?, ?, ?, ?, ?, ?)`,
    ).run(token, shortCode(), area.id, now, input.adults, input.kids, seats, input.name, now);
    const b = getBooking(token)!;
    const alloc = input.alloc?.length ? input.alloc : suggest(area.id, seats);
    if (!alloc.length) throw new BookingError("Gerade sind nicht genug Plätze frei.", 409);
    seat(b, alloc, now);
  });
}

export function leave(id: number, now = Date.now()) {
  db().prepare("UPDATE bookings SET status = 'left', left_at = ? WHERE id = ? AND status = 'seated'").run(now, id);
}

/** Gruppe an andere Tische setzen (z. B. zusammenrücken). */
export function move(id: number, alloc: Alloc[], now = Date.now()) {
  return tx(() => {
    const b = getBookingById(id);
    if (!b || b.status !== "seated") throw new BookingError("Diese Gruppe sitzt gerade nicht.");
    db().prepare("DELETE FROM seatings WHERE booking_id = ?").run(id);
    seat(b, alloc, now);
  });
}

export function noShow(id: number) {
  db().prepare("UPDATE bookings SET status = 'noshow' WHERE id = ? AND status = 'confirmed'").run(id);
}

/* ────────────────────────────── Einrichtung (Bereiche & Tische) ────────────────────────────── */

export type AreaInput = Pick<Area, "name" | "subtitle" | "stay_minutes" | "entry" | "kids_need_seat" | "kid_optional" | "bookable" | "active"> & {
  id?: number; tables: { id?: number; label: string; seats: number; active: number }[];
};

export function saveSetup(list: AreaInput[]) {
  return tx(() => {
    const d = db();
    const seatedTables = new Set(seatedByTable().map((s) => s.table_id));
    list.forEach((a, i) => {
      let areaId = a.id;
      if (areaId) {
        d.prepare(`UPDATE areas SET name = ?, subtitle = ?, stay_minutes = ?, entry = ?, kids_need_seat = ?, kid_optional = ?, bookable = ?, active = ?, sort = ? WHERE id = ?`)
          .run(a.name, a.subtitle, a.stay_minutes, a.entry, a.kids_need_seat, a.kid_optional, a.bookable, a.active, i, areaId);
      } else {
        areaId = Number(d.prepare(`INSERT INTO areas (name, subtitle, stay_minutes, entry, kids_need_seat, kid_optional, bookable, active, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
          .run(a.name, a.subtitle, a.stay_minutes, a.entry, a.kids_need_seat, a.kid_optional, a.bookable, a.active, i).lastInsertRowid);
      }
      a.tables.forEach((t, j) => {
        if (t.id) {
          if (!t.active && seatedTables.has(t.id)) throw new BookingError(`Am Tisch ${t.label} sitzen gerade Gäste. Erst freigeben, dann entfernen.`);
          d.prepare("UPDATE tables SET label = ?, seats = ?, active = ?, sort = ?, area_id = ? WHERE id = ?").run(t.label, t.seats, t.active, j, areaId!, t.id);
        } else if (t.active) {
          d.prepare("INSERT INTO tables (area_id, label, seats, sort) VALUES (?, ?, ?, ?)").run(areaId!, t.label, t.seats, j);
        }
      });
    });
  });
}

/* ────────────────────────────── Aufräumen ────────────────────────────── */

let lastMaintenance = 0;
/** Unbezahlte Buchungen verfallen lassen, persönliche Daten nach 30 Tagen löschen. Höchstens alle 10 Minuten. */
function maintenance(now: number) {
  if (now - lastMaintenance < 10 * MIN) return;
  lastMaintenance = now;
  const d = db();
  d.prepare("UPDATE bookings SET status = 'expired' WHERE status = 'pending' AND created_at < ?").run(now - PENDING_TTL);
  // Reservierte, aber nie gekommene Gäste am Ende des Tages als „nicht erschienen“ markieren
  d.prepare("UPDATE bookings SET status = 'noshow' WHERE status = 'confirmed' AND start_at < ?").run(now - 12 * HOUR);
  // Vergessen auszutragen: nach 12 Stunden automatisch als gegangen markieren
  d.prepare("UPDATE bookings SET status = 'left', left_at = seated_at + ? WHERE status = 'seated' AND seated_at < ?").run(4 * HOUR, now - 12 * HOUR);
  d.prepare("UPDATE bookings SET name = '', email = '', phone = '', note = '' WHERE start_at < ? AND (name != '' OR email != '' OR phone != '' OR note != '')")
    .run(now - KEEP_PERSONAL_DAYS * 24 * HOUR);
}
