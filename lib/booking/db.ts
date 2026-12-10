import "server-only";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

// Eine SQLite-Datei im Container (eingebaut in Node, kein extra Datenbank-Dienst).
// In Coolify ein persistentes Volume auf /app/data legen, sonst sind Buchungen nach einem Deploy weg.
const DIR = process.env.DATA_DIR || join(process.cwd(), "data");

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 3000;

CREATE TABLE IF NOT EXISTS areas (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  subtitle      TEXT NOT NULL DEFAULT '',
  stay_minutes  INTEGER NOT NULL DEFAULT 120,  -- übliche Aufenthaltsdauer, nur für die Planung
  entry         INTEGER NOT NULL DEFAULT 1,     -- 1 = Eintritt laut Preisliste wird bei der Reservierung bezahlt
  kids_need_seat INTEGER NOT NULL DEFAULT 0,   -- 1 = auch Kinder brauchen einen Sitzplatz (z. B. Café)
  kid_optional  INTEGER NOT NULL DEFAULT 0,     -- 1 = auch ohne Kind buchbar (Erwachsenen-Eintritt)
  bookable      INTEGER NOT NULL DEFAULT 1,
  sort          INTEGER NOT NULL DEFAULT 0,
  active        INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS tables (
  id      INTEGER PRIMARY KEY,
  area_id INTEGER NOT NULL REFERENCES areas(id),
  label   TEXT NOT NULL,
  seats   INTEGER NOT NULL,
  sort    INTEGER NOT NULL DEFAULT 0,
  active  INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS bookings (
  id          INTEGER PRIMARY KEY,
  token       TEXT NOT NULL UNIQUE,
  code        TEXT NOT NULL,                -- kurzer Code zum Ansagen, z. B. "K7M2"
  area_id     INTEGER NOT NULL REFERENCES areas(id),
  source      TEXT NOT NULL,                -- online | walkin
  status      TEXT NOT NULL,                -- pending | confirmed | seated | left | cancelled | expired | noshow
  start_at    INTEGER NOT NULL,
  seated_at   INTEGER,
  left_at     INTEGER,
  adults      INTEGER NOT NULL,
  kids        INTEGER NOT NULL,
  seats       INTEGER NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL DEFAULT 0,
  paid        INTEGER NOT NULL DEFAULT 0,
  stripe_session TEXT,
  stripe_payment TEXT,
  refunded    INTEGER NOT NULL DEFAULT 0,
  mailed      INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_area_start ON bookings(area_id, start_at);
CREATE INDEX IF NOT EXISTS bookings_status ON bookings(status);

-- Sperrzeiten: Feiern, Kurse, Schließtage. area_id NULL = ganzer Raum.
CREATE TABLE IF NOT EXISTS blocks (
  id         INTEGER PRIMARY KEY,
  area_id    INTEGER REFERENCES areas(id),
  start_at   INTEGER NOT NULL,
  end_at     INTEGER NOT NULL,
  note       TEXT NOT NULL DEFAULT '',     -- nur intern, erscheint nie auf der Website
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS blocks_time ON blocks(start_at, end_at);

-- Wer sitzt wo: eine Gruppe kann sich auf mehrere Tische verteilen, ein Tisch kann geteilt werden.
CREATE TABLE IF NOT EXISTS seatings (
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  table_id   INTEGER NOT NULL REFERENCES tables(id),
  seats      INTEGER NOT NULL,
  PRIMARY KEY (booking_id, table_id)
);
`;

// Startwerte, nur beim allerersten Start. Danach in der Team-App unter „Einrichtung“ ändern.
function seed(db: DatabaseSync) {
  const n = db.prepare("SELECT COUNT(*) AS n FROM areas").get() as { n: number };
  if (n.n > 0) return;
  // Tische und Plätze sind nur Platzhalter, bis der echte Raumplan eingetragen ist.
  const areas: [string, string, number, number, number, [string, number][]][] = [
    ["Spielbereich", "Mit Eintritt", 1, 0, 0, [["S1", 4], ["S2", 4], ["S3", 4], ["S4", 4]]],
    ["Babybereich", "Ruhiger Babybereich, mit Eintritt", 1, 0, 0, [["B1", 2], ["B2", 2]]],
    ["Café", "Elternplätze, Kinder spielen nebenan", 1, 0, 0, [["C1", 2], ["C2", 2], ["C3", 4]]],
    ["Arbeitsbereich", "Auch ohne Kind, gratis WLAN", 1, 0, 1, [["A1", 1], ["A2", 1], ["A3", 1]]],
  ];
  const ia = db.prepare("INSERT INTO areas (name, subtitle, stay_minutes, entry, kids_need_seat, kid_optional, sort) VALUES (?, ?, 120, ?, ?, ?, ?)");
  const it = db.prepare("INSERT INTO tables (area_id, label, seats, sort) VALUES (?, ?, ?, ?)");
  areas.forEach(([name, sub, entry, kidsSeat, kidOpt, tables], i) => {
    const r = ia.run(name, sub, entry, kidsSeat, kidOpt, i);
    tables.forEach(([label, seats], j) => it.run(Number(r.lastInsertRowid), label, seats, j));
  });
}

const g = globalThis as unknown as { __bibisDb?: DatabaseSync };

export function db() {
  if (!g.__bibisDb) {
    mkdirSync(DIR, { recursive: true });
    const d = new DatabaseSync(join(DIR, "bibis.sqlite"));
    d.exec(SCHEMA);
    // Spalten, die nach der ersten Version dazugekommen sind
    try { d.exec("ALTER TABLE areas ADD COLUMN kid_optional INTEGER NOT NULL DEFAULT 0"); } catch { /* schon vorhanden */ }
    seed(d);
    g.__bibisDb = d;
  }
  return g.__bibisDb;
}

/** Mehrere Schritte als Einheit: entweder alles oder nichts (verhindert Doppelbuchungen). */
export function tx<T>(fn: () => T): T {
  const d = db();
  d.exec("BEGIN IMMEDIATE");
  try {
    const r = fn();
    d.exec("COMMIT");
    return r;
  } catch (e) {
    d.exec("ROLLBACK");
    throw e;
  }
}
