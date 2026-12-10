// Zeit-Helfer für Wien. Der Server läuft im Container in UTC, Öffnungszeiten gelten aber in Wien.
// Alle Zeitpunkte werden als Millisekunden (UTC) gespeichert und nur für Anzeige/Öffnungszeiten umgerechnet.

export const TZ = "Europe/Vienna";

// Öffnungszeiten: Mo–Sa 9–19 Uhr (Minuten ab Mitternacht). Wochentag 0 = Sonntag.
export const OPENING = { days: [1, 2, 3, 4, 5, 6], from: 9 * 60, to: 19 * 60 } as const;
export const SLOT_STEP = 30; // Reservierung zur vollen und halben Stunde
export const LAST_START_BEFORE_CLOSE = 60; // letzte Reservierung 1 h vor Schluss
export const BOOK_DAYS_AHEAD = 30;

export const MIN = 60_000;
export const HOUR = 60 * MIN;

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
});
const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Wiener Ortszeit eines Zeitpunkts: Datum "YYYY-MM-DD", Minuten ab Mitternacht, Wochentag. */
export function vienna(ms: number) {
  const p = Object.fromEntries(fmt.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute), weekday: WD[p.weekday as string] };
}

/** Zeitpunkt (UTC-ms) für ein Wiener Datum und Minuten ab Mitternacht. */
export function fromVienna(date: string, minutes: number) {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const offset = (ms: number) => {
    const v = vienna(ms);
    const [vy, vm, vd] = v.date.split("-").map(Number);
    return Date.UTC(vy, vm - 1, vd, 0, v.minutes) - ms;
  };
  let t = guess - offset(guess);
  t = guess - offset(t); // zweiter Durchgang für die Sommerzeit-Umstellung
  return t;
}

export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function weekdayOf(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(date: string, n: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export const isOpenDay = (date: string) => (OPENING.days as readonly number[]).includes(weekdayOf(date));
export const closingOf = (date: string) => fromVienna(date, OPENING.to);
export const openingOf = (date: string) => fromVienna(date, OPENING.from);

export function isOpenAt(ms: number) {
  const v = vienna(ms);
  return isOpenDay(v.date) && v.minutes >= OPENING.from && v.minutes < OPENING.to;
}

/** Nächste Öffnung ab jetzt (für „Geschlossen, wieder offen …“). */
export function nextOpening(now: number) {
  let date = vienna(now).date;
  for (let i = 0; i < 8; i++) {
    if (isOpenDay(date)) {
      const t = openingOf(date);
      if (t > now) return t;
    }
    date = addDays(date, 1);
  }
  return now;
}

export const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
export const timeText = (ms: number) => hhmm(vienna(ms).minutes);

export function dateText(ms: number, opts: Intl.DateTimeFormatOptions = { weekday: "long", day: "numeric", month: "long" }) {
  return new Intl.DateTimeFormat("de-AT", { timeZone: TZ, ...opts }).format(new Date(ms));
}
