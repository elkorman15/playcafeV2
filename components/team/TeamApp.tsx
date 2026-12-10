"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "@/app/booking.css";

/* ───────── Typen (wie /api/team liefert) ───────── */
type Group = { bookingId: number; name: string; code: string; seats: number; adults: number; kids: number; since: number; overdue: boolean };
type TTable = { id: number; label: string; seats: number; groups: Group[] };
type TArea = { id: number; name: string; subtitle: string; stay: number; capacity: number; used: number; kidsNeedSeat: boolean; tables: TTable[] };
type TBooking = {
  id: number; code: string; areaId: number; source: string; status: string; start: number; time: string; name: string; phone: string; note: string;
  adults: number; kids: number; seats: number; paid: boolean; price: number; late: boolean; tables: string[];
};
type TBlock = { id: number; areaId: number | null; start: number; end: number; note: string; date: string; from: string; to: string; wholeDay: boolean; conflicts: number };
type State = { now: number; open: boolean; holdMinutes: number; areas: TArea[]; bookings: TBooking[]; blocks: TBlock[] };
type Alloc = { tableId: number; seats: number };
type Dlg =
  | { kind: "checkin"; booking: TBooking }
  | { kind: "walkin"; areaId: number; tableId?: number }
  | { kind: "table"; areaId: number; tableId: number }
  | { kind: "move"; booking: TBooking }
  | { kind: "cancel"; booking: TBooking }
  | { kind: "scan" };

const euro = (c: number) => `${(c / 100).toFixed(2).replace(".", ",").replace(",00", "")} €`;
const clock = (ms: number) => new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", hour: "2-digit", minute: "2-digit" }).format(ms);
const since = (ms: number, now: number) => { const m = Math.max(0, Math.round((now - ms) / 60000)); return m < 60 ? `${m} Min.` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`; };
const who = (a: number, k: number) => `${a} Erw.${k ? ` + ${k} Ki.` : ""}`;
const usedOf = (t: TTable, skip?: number) => t.groups.filter((g) => g.bookingId !== skip).reduce((s, g) => s + g.seats, 0);

/** Wie der Server: leerer passender Tisch, sonst Tisch mit genug Platz, sonst verteilen. */
function suggest(area: TArea, seats: number, skip?: number): number[] {
  const t = area.tables.map((x) => ({ id: x.id, seats: x.seats, used: usedOf(x, skip), free: x.seats - usedOf(x, skip) }));
  const empty = t.filter((x) => x.used === 0 && x.seats >= seats).sort((a, b) => a.seats - b.seats)[0];
  if (empty) return [empty.id];
  const shared = t.filter((x) => x.free >= seats).sort((a, b) => a.free - b.free)[0];
  if (shared) return [shared.id];
  const out: number[] = [];
  let left = seats;
  for (const x of [...t].sort((a, b) => b.free - a.free)) { if (left > 0 && x.free > 0) { out.push(x.id); left -= x.free; } }
  return out;
}

function distribute(area: TArea, ids: number[], seats: number, skip?: number) {
  const alloc: Alloc[] = [];
  let left = seats;
  for (const id of ids) {
    const t = area.tables.find((x) => x.id === id);
    if (!t || left <= 0) continue;
    const n = Math.min(t.seats - usedOf(t, skip), left);
    if (n > 0) { alloc.push({ tableId: id, seats: n }); left -= n; }
  }
  return { alloc, missing: left };
}

/* ───────── Login ───────── */
export function TeamLogin({ configured }: { configured: boolean }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="team" style={{ display: "grid", placeItems: "center", padding: "1.5rem" }}>
      <form className="bk-step" style={{ width: "min(380px,100%)" }} onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const pin = (e.currentTarget.elements.namedItem("pin") as HTMLInputElement).value;
        const r = await fetch("/api/team/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) }).catch(() => null);
        if (r?.ok) location.reload();
        else { setErr(((await r?.json().catch(() => ({}))) as { error?: string })?.error ?? "Keine Verbindung."); setBusy(false); }
      }}>
        <h2>BiBi&apos;s Team</h2>
        {!configured && <p className="msg" style={{ background: "var(--butter)" }}>Noch keine TEAM_PIN gesetzt. In Coolify unter Environment Variables eintragen (mind. 6 Zeichen) und neu starten.</p>}
        <div className="field">
          <label htmlFor="pin">PIN</label>
          <input className="input" id="pin" name="pin" type="password" inputMode="numeric" autoComplete="current-password" autoFocus />
        </div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn" disabled={busy}>Anmelden</button>
      </form>
    </div>
  );
}

/* ───────── App ───────── */
export default function TeamApp() {
  const [s, setS] = useState<State | null>(null);
  const [tab, setTab] = useState<"plan" | "list" | "blocks" | "setup">("plan");
  const [dlg, setDlg] = useState<Dlg | null>(null);
  const [toast, setToast] = useState<{ t: string; bad?: boolean } | null>(null);
  const [q, setQ] = useState("");

  const show = useCallback((t: string, bad = false) => { setToast({ t, bad }); setTimeout(() => setToast(null), 3500); }, []);

  const load = useCallback(async () => {
    const r = await fetch("/api/team", { cache: "no-store" }).catch(() => null);
    if (r?.status === 401) return location.reload();
    if (r?.ok) setS(await r.json());
  }, []);

  useEffect(() => {
    load();
    const i = setInterval(load, 10_000);
    return () => clearInterval(i);
  }, [load]);

  const act = useCallback(async (body: Record<string, unknown>, ok?: string) => {
    const r = await fetch("/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as State & { error?: string };
    if (!r?.ok) { show(d?.error ?? "Keine Verbindung.", true); return false; }
    setS(d);
    if (ok) show(ok);
    return true;
  }, [show]);

  if (!s) return <div className="team"><div className="team-main"><div className="live-skel" /></div></div>;

  const used = s.areas.reduce((n, a) => n + a.used, 0);
  const cap = s.areas.reduce((n, a) => n + a.capacity, 0);
  const areaOf = (id: number) => s.areas.find((a) => a.id === id);

  return (
    <div className="team">
      <header className="team-bar">
        <h1>BiBi&apos;s Team <small>{clock(s.now)} · {used}/{cap} Plätze belegt{s.open ? "" : " · geschlossen"}</small></h1>
        <nav className="team-tabs" aria-label="Ansicht">
          {([["plan", "Tischplan"], ["list", `Reservierungen (${s.bookings.filter((b) => b.status === "confirmed" || b.status === "pending").length})`], ["blocks", "Sperrzeiten"], ["setup", "Einrichtung"]] as const).map(([k, l]) => (
            <button key={k} type="button" className="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>
          ))}
        </nav>
        <button type="button" className="btn soft" onClick={() => setDlg({ kind: "scan" })}>QR scannen</button>
        <button type="button" className="btn" onClick={() => setDlg({ kind: "walkin", areaId: s.areas[0]?.id })}>+ Ohne Reservierung</button>
      </header>

      <main className="team-main">
        {tab === "plan" && s.areas.map((a) => (
          <section className="t-area" key={a.id}>
            <header>
              <h2>{a.name}</h2>
              <span>{a.used}/{a.capacity} Plätze · {a.capacity ? Math.round((a.used / a.capacity) * 100) : 0} %</span>
            </header>
            {s.blocks.filter((b) => b.areaId === null || b.areaId === a.id).map((b) => (
              <p key={b.id} className="msg" style={{ background: b.start <= s.now && b.end > s.now ? "var(--blush)" : "var(--butter)", marginBottom: ".8rem" }}>
                {b.start <= s.now && b.end > s.now ? "Jetzt gesperrt" : "Heute gesperrt"}: {b.wholeDay ? "ganzer Tag" : `${b.from}–${b.to} Uhr`}{b.note ? ` · ${b.note}` : ""}
              </p>
            ))}
            <div className="t-tables">
              {a.tables.map((t) => {
                const u = usedOf(t);
                const st = u === 0 ? "st-free" : u >= t.seats ? "st-full" : "st-part";
                const next = s.bookings.find((b) => b.areaId === a.id && b.status === "confirmed" && b.start > s.now && b.start - s.now < 30 * 60000);
                return (
                  <button type="button" key={t.id} className={`t-table ${st}`} onClick={() => setDlg(u ? { kind: "table", areaId: a.id, tableId: t.id } : { kind: "walkin", areaId: a.id, tableId: t.id })}
                    aria-label={`Tisch ${t.label}, ${u} von ${t.seats} Plätzen belegt`}>
                    <span className="tl"><b>{t.label}</b><span>{u}/{t.seats}</span></span>
                    <span className="seats" aria-hidden="true">{Array.from({ length: t.seats }, (_, i) => <i key={i} className={i < u ? "on" : ""} />)}</span>
                    {t.groups.map((g) => (
                      <span key={g.bookingId} className={`grp${g.overdue ? " over" : ""}`}>{g.name}<small>{who(g.adults, g.kids)} · seit {since(g.since, s.now)}</small></span>
                    ))}
                    {!u && next && <span className="grp"><small>Reservierung {next.time} in diesem Bereich</small></span>}
                  </button>
                );
              })}
            </div>
          </section>
        ))}

        {tab === "list" && (
          <section className="t-area">
            <header>
              <h2>Heute</h2>
              <input className="input" style={{ maxWidth: 320 }} placeholder="Name oder Code suchen" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Suchen" />
            </header>
            <BookingList s={s} q={q} areaOf={areaOf} setDlg={setDlg} act={act} />
          </section>
        )}

        {tab === "blocks" && <Blocks areas={s.areas} show={show} reload={load} />}
        {tab === "setup" && <Setup show={show} reload={load} />}
      </main>

      {dlg && <Dialogs dlg={dlg} s={s} close={() => setDlg(null)} setDlg={setDlg} act={act} show={show} />}
      {toast && <div className={`toast${toast.bad ? " bad" : ""}`} role="status">{toast.t}</div>}
      <p style={{ textAlign: "center", padding: "1rem" }}>
        <button type="button" className="mini" onClick={async () => { await fetch("/api/team/login", { method: "DELETE" }); location.reload(); }}>Abmelden</button>
      </p>
    </div>
  );
}

function BookingList({ s, q, areaOf, setDlg, act }: { s: State; q: string; areaOf: (id: number) => TArea | undefined; setDlg: (d: Dlg) => void; act: (b: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  const term = q.trim().toLowerCase();
  const list = s.bookings.filter((b) => b.source === "online" || b.status === "seated").filter((b) => !term || b.name.toLowerCase().includes(term) || b.code.toLowerCase() === term);
  const groups: [string, TBooking[]][] = [
    ["Kommen noch", list.filter((b) => b.status === "confirmed" || b.status === "pending")],
    ["Sind da", list.filter((b) => b.status === "seated")],
    ["Erledigt", list.filter((b) => ["left", "noshow", "cancelled"].includes(b.status))],
  ];
  if (!list.length) return <p className="empty">{term ? "Nichts gefunden." : "Heute gibt es keine Reservierungen."}</p>;
  return (
    <div style={{ display: "grid", gap: "1.2rem" }}>
      {groups.filter(([, l]) => l.length).map(([title, l]) => (
        <div key={title} className="t-list">
          <h3 style={{ fontSize: "1.05rem" }}>{title} ({l.length})</h3>
          {l.map((b) => {
            const done = ["left", "noshow", "cancelled"].includes(b.status);
            return (
              <div key={b.id} className={`t-row${b.late ? " late" : ""}${done ? " done" : ""}`}>
                <span className="tm">{b.time}</span>
                <span className="who">
                  <b>{b.name || "Ohne Name"}</b>
                  <span className="badge">{b.code}</span>
                  {b.paid ? <span className="badge ok">bezahlt {euro(b.price)}</span> : b.price ? <span className="badge warn">offen {euro(b.price)}</span> : null}
                  {b.status === "pending" && <span className="badge warn">Zahlung läuft</span>}
                  {b.late && <span className="badge warn">überfällig, Platz freigegeben</span>}
                  {b.status === "noshow" && <span className="badge bad">nicht erschienen</span>}
                  {b.status === "cancelled" && <span className="badge bad">storniert</span>}
                  <small>{areaOf(b.areaId)?.name} · {who(b.adults, b.kids)}{b.tables.length ? ` · Tisch ${b.tables.join(", ")}` : ""}{b.phone ? ` · ${b.phone}` : ""}{b.note ? ` · „${b.note}“` : ""}</small>
                </span>
                <span className="acts">
                  {(b.status === "confirmed" || b.status === "pending") && <>
                    <button type="button" className="mini go" onClick={() => setDlg({ kind: "checkin", booking: b })}>Einchecken</button>
                    {b.late && <button type="button" className="mini warn" onClick={() => act({ action: "noshow", id: b.id }, "Als nicht erschienen markiert")}>Nicht gekommen</button>}
                    <button type="button" className="mini bad" onClick={() => setDlg({ kind: "cancel", booking: b })}>Stornieren</button>
                  </>}
                  {b.status === "seated" && <>
                    <button type="button" className="mini" onClick={() => setDlg({ kind: "move", booking: b })}>Umsetzen</button>
                    <button type="button" className="mini go" onClick={() => act({ action: "leave", id: b.id }, "Tisch freigegeben")}>Gegangen</button>
                  </>}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ───────── Dialoge ───────── */
function Modal({ title, close, children }: { title: string; close: () => void; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    const onClose = () => close();
    d?.addEventListener("close", onClose);
    return () => d?.removeEventListener("close", onClose);
  }, [close]);
  return (
    <dialog ref={ref} className="dlg" aria-labelledby="dlg-t">
      <div className="dh"><h2 id="dlg-t">{title}</h2><button type="button" className="x" aria-label="Schließen" onClick={() => ref.current?.close()}>×</button></div>
      <div className="db">{children}</div>
    </dialog>
  );
}

function TablePicker({ area, seats, ids, setIds, skip }: { area: TArea; seats: number; ids: number[]; setIds: (v: number[]) => void; skip?: number }) {
  const { alloc, missing } = distribute(area, ids, seats, skip);
  return (
    <div style={{ display: "grid", gap: ".5rem" }}>
      <span className="lbl">Tisch (mehrere antippen, um die Gruppe zu verteilen)</span>
      <div className="pick">
        {area.tables.map((t) => {
          const free = t.seats - usedOf(t, skip);
          const on = ids.includes(t.id);
          const n = alloc.find((a) => a.tableId === t.id)?.seats;
          return (
            <button type="button" key={t.id} aria-pressed={on} disabled={!on && free <= 0}
              onClick={() => setIds(on ? ids.filter((x) => x !== t.id) : [...ids, t.id])}>
              <b>{t.label}</b><small>{free} von {t.seats} frei{on && n ? ` · ${n} hier` : ""}</small>
            </button>
          );
        })}
      </div>
      {missing > 0 && <p className="err">Noch {missing} {missing === 1 ? "Platz" : "Plätze"} ohne Tisch. Weiteren Tisch antippen.</p>}
    </div>
  );
}

function Stepper({ label, value, min, set }: { label: string; value: number; min: number; set: (n: number) => void }) {
  return (
    <div className="calc" style={{ padding: 0, background: "none", gap: 0 }}>
      <div className="row" style={{ background: "#fff" }}>
        <span>{label}</span>
        <div className="step">
          <button type="button" aria-label={`${label} weniger`} disabled={value <= min} onClick={() => set(value - 1)}>−</button>
          <output>{value}</output>
          <button type="button" aria-label={`${label} mehr`} disabled={value >= 16} onClick={() => set(value + 1)}>+</button>
        </div>
      </div>
    </div>
  );
}

function Dialogs({ dlg, s, close, setDlg, act, show }: {
  dlg: Dlg; s: State; close: () => void; setDlg: (d: Dlg | null) => void; act: (b: Record<string, unknown>, ok?: string) => Promise<boolean>; show: (t: string, bad?: boolean) => void;
}) {
  if (dlg.kind === "checkin" || dlg.kind === "move") return <SeatDialog key={dlg.kind + dlg.booking.id} dlg={dlg} s={s} close={close} act={act} />;
  if (dlg.kind === "walkin") return <WalkInDialog key={`w${dlg.areaId}${dlg.tableId}`} dlg={dlg} s={s} close={close} act={act} />;
  if (dlg.kind === "scan") return <ScanDialog s={s} close={close} setDlg={setDlg} show={show} />;
  if (dlg.kind === "cancel") return <CancelDialog b={dlg.booking} close={close} act={act} />;
  // Tisch angetippt: wer sitzt hier?
  const area = s.areas.find((a) => a.id === dlg.areaId)!;
  const t = area.tables.find((x) => x.id === dlg.tableId)!;
  const free = t.seats - usedOf(t);
  return (
    <Modal title={`Tisch ${t.label} · ${usedOf(t)}/${t.seats}`} close={close}>
      {t.groups.map((g) => {
        const b = s.bookings.find((x) => x.id === g.bookingId);
        return (
          <div key={g.bookingId} className="t-row" style={{ gridTemplateColumns: "1fr auto" }}>
            <span className="who"><b>{g.name}</b><small>{who(g.adults, g.kids)} · {g.seats} Plätze hier · seit {since(g.since, s.now)}</small></span>
            <span className="acts">
              {b && <button type="button" className="mini" onClick={() => setDlg({ kind: "move", booking: b })}>Umsetzen</button>}
              <button type="button" className="mini go" onClick={async () => { if (await act({ action: "leave", id: g.bookingId }, "Tisch freigegeben")) close(); }}>Gegangen</button>
            </span>
          </div>
        );
      })}
      {free > 0 && <button type="button" className="btn soft" onClick={() => setDlg({ kind: "walkin", areaId: area.id, tableId: t.id })}>Weitere Gäste dazusetzen ({free} frei)</button>}
    </Modal>
  );
}

function SeatDialog({ dlg, s, close, act }: { dlg: { kind: "checkin" | "move"; booking: TBooking }; s: State; close: () => void; act: (b: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  const b = dlg.booking;
  const area = s.areas.find((a) => a.id === b.areaId)!;
  const skip = dlg.kind === "move" ? b.id : undefined;
  const [ids, setIds] = useState(() => suggest(area, b.seats, skip));
  const { alloc, missing } = distribute(area, ids, b.seats, skip);
  return (
    <Modal title={dlg.kind === "checkin" ? `${b.name || "Gast"} einchecken` : `${b.name || "Gruppe"} umsetzen`} close={close}>
      <p style={{ fontWeight: 700 }}>
        {area.name} · {who(b.adults, b.kids)} · {b.seats} {b.seats === 1 ? "Platz" : "Plätze"} · {b.time} Uhr{" "}
        {b.paid ? <span className="badge ok">bezahlt</span> : b.price ? <span className="badge warn">{euro(b.price)} vor Ort kassieren</span> : null}
      </p>
      {b.note && <p className="msg" style={{ background: "var(--butter)" }}>„{b.note}“</p>}
      <TablePicker area={area} seats={b.seats} ids={ids} setIds={setIds} skip={skip} />
      <button type="button" className="btn" disabled={missing > 0 || !alloc.length}
        onClick={async () => { if (await act({ action: dlg.kind, id: b.id, alloc }, dlg.kind === "checkin" ? "Eingecheckt" : "Umgesetzt")) close(); }}>
        {dlg.kind === "checkin" ? "Einchecken" : "Umsetzen"}
      </button>
    </Modal>
  );
}

function WalkInDialog({ dlg, s, close, act }: { dlg: { areaId: number; tableId?: number }; s: State; close: () => void; act: (b: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  const [areaId, setAreaId] = useState(dlg.areaId);
  const [adults, setAdults] = useState(1);
  const [kids, setKids] = useState(0);
  const [name, setName] = useState("");
  const area = s.areas.find((a) => a.id === areaId)!;
  const seats = Math.max(1, adults + (area.kidsNeedSeat ? kids : 0));
  const [ids, setIds] = useState<number[]>(dlg.tableId ? [dlg.tableId] : suggest(area, seats));
  const { alloc, missing } = distribute(area, ids, seats);
  const pickArea = (id: number) => { setAreaId(id); const a = s.areas.find((x) => x.id === id)!; setIds(suggest(a, Math.max(1, adults + (a.kidsNeedSeat ? kids : 0)))); };
  return (
    <Modal title="Gäste ohne Reservierung" close={close}>
      <div className="tabs" style={{ marginBottom: 0 }}>
        {s.areas.map((a) => <button type="button" key={a.id} className="tab" aria-selected={a.id === areaId} onClick={() => pickArea(a.id)}>{a.name} ({a.capacity - a.used} frei)</button>)}
      </div>
      <div className="two">
        <Stepper label="Erwachsene" value={adults} min={1} set={setAdults} />
        <Stepper label="Kinder" value={kids} min={0} set={setKids} />
      </div>
      <div className="field">
        <label htmlFor="wi-name">Name <small style={{ fontWeight: 600 }}>(optional, hilft beim Wiederfinden)</small></label>
        <input className="input" id="wi-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
      </div>
      <TablePicker area={area} seats={seats} ids={ids} setIds={setIds} />
      <button type="button" className="btn" disabled={missing > 0 || !alloc.length}
        onClick={async () => { if (await act({ action: "walkin", areaId, adults, kids, name, alloc }, "Gäste eingetragen")) close(); }}>
        Hinsetzen ({seats} {seats === 1 ? "Platz" : "Plätze"})
      </button>
    </Modal>
  );
}

function CancelDialog({ b, close, act }: { b: TBooking; close: () => void; act: (b: Record<string, unknown>, ok?: string) => Promise<boolean> }) {
  const [refund, setRefund] = useState(true);
  return (
    <Modal title="Reservierung stornieren" close={close}>
      <p><b>{b.name}</b>, {b.time} Uhr, {who(b.adults, b.kids)}</p>
      {b.paid && <label className="check"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /><span>{euro(b.price)} über Stripe zurückerstatten</span></label>}
      <button type="button" className="btn" onClick={async () => { if (await act({ action: "cancel", id: b.id, refund: b.paid && refund }, "Storniert")) close(); }}>Stornieren</button>
    </Modal>
  );
}

/* QR-Code mit der Tablet-Kamera lesen. Chrome/Android: BarcodeDetector, sonst (iPad) jsQR. */
function ScanDialog({ s, close, setDlg, show }: { s: State; close: () => void; setDlg: (d: Dlg | null) => void; show: (t: string, bad?: boolean) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [code, setCode] = useState("");
  const [camErr, setCamErr] = useState("");
  const busy = useRef(false);

  const lookup = useCallback(async (text: string) => {
    if (busy.current) return;
    busy.current = true;
    const r = await fetch("/api/team", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lookup", code: text }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { booking?: TBooking & { date: string }; error?: string };
    busy.current = false;
    if (!r?.ok || !d.booking) { show(d?.error ?? "Nicht gefunden.", true); return; }
    const full = s.bookings.find((b) => b.id === d.booking!.id);
    if (!full) { show(`Reservierung ist für ${d.booking.date}, ${d.booking.time} Uhr.`, true); return; }
    if (full.status === "seated") { show(`${full.name} ist schon eingecheckt.`); return; }
    if (!["confirmed", "pending", "noshow"].includes(full.status)) { show("Diese Reservierung ist nicht mehr gültig.", true); return; }
    setDlg({ kind: "checkin", booking: full });
  }, [s.bookings, setDlg, show]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let raf = 0;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        type Detector = { detect: (s: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
        const BD = (window as unknown as { BarcodeDetector?: new (o: { formats: string[] }) => Detector }).BarcodeDetector;
        const detector = BD ? new BD({ formats: ["qr_code"] }) : null;
        const jsQR = detector ? null : (await import("jsqr")).default;
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        const tick = async () => {
          if (stop) return;
          if (v.readyState >= 2 && !busy.current) {
            let found: string | null = null;
            if (detector) found = (await detector.detect(v).catch(() => []))[0]?.rawValue ?? null;
            else if (jsQR) {
              canvas.width = v.videoWidth; canvas.height = v.videoHeight;
              ctx.drawImage(v, 0, 0);
              found = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)?.data ?? null;
            }
            if (found) await lookup(found);
          }
          raf = window.setTimeout(tick, 250) as unknown as number;
        };
        tick();
      } catch {
        setCamErr("Kamera nicht verfügbar. Code oder Name eintippen geht immer.");
      }
    })();
    return () => { stop = true; clearTimeout(raf); stream?.getTracks().forEach((t) => t.stop()); };
  }, [lookup]);

  return (
    <Modal title="Reservierung scannen" close={close}>
      <div className="scan">{camErr ? <p className="msg" style={{ background: "var(--butter)" }}>{camErr}</p> : <video ref={video} muted playsInline />}</div>
      <form style={{ display: "flex", gap: ".5rem" }} onSubmit={(e) => { e.preventDefault(); if (code.trim()) lookup(code); }}>
        <input className="input" placeholder="4-stelliger Code" value={code} onChange={(e) => setCode(e.target.value)} aria-label="Code" autoCapitalize="characters" />
        <button className="btn">Suchen</button>
      </form>
      <p className="dlg-note">Ohne Code: im Tab „Reservierungen“ nach dem Namen suchen.</p>
    </Modal>
  );
}

/* ───────── Einrichtung: Bereiche und Tische ───────── */
type SArea = { id?: number; name: string; subtitle: string; stay_minutes: number; entry: number; kids_need_seat: number; kid_optional: number; bookable: number; active: number; tables: { id?: number; label: string; seats: number; active: number }[] };

function Setup({ show, reload }: { show: (t: string, bad?: boolean) => void; reload: () => void }) {
  const [areas, setAreas] = useState<SArea[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    fetch("/api/team/einrichtung", { cache: "no-store" }).then((r) => r.json()).then((d) => setAreas(d.areas));
  }, []);

  const upd = (i: number, f: (a: SArea) => SArea) => { setAreas((l) => l!.map((a, j) => (j === i ? f(a) : a))); setDirty(true); };
  const total = useMemo(() => areas?.filter((a) => a.active).reduce((n, a) => n + a.tables.filter((t) => t.active).reduce((m, t) => m + t.seats, 0), 0) ?? 0, [areas]);

  if (!areas) return <div className="live-skel" />;

  const save = async () => {
    setBusy(true);
    const r = await fetch("/api/team/einrichtung", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ areas: areas.map((a) => ({ ...a, bookable: !!a.bookable, active: !!a.active, tables: a.tables.map((t) => ({ ...t, active: !!t.active })) })) }) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { areas?: SArea[]; error?: string };
    setBusy(false);
    if (!r?.ok || !d.areas) return show(d?.error ?? "Speichern fehlgeschlagen.", true);
    setAreas(d.areas);
    setDirty(false);
    show("Gespeichert");
    reload();
  };

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <div className="t-area" style={{ display: "flex", flexWrap: "wrap", gap: "1rem", alignItems: "center", justifyContent: "space-between" }}>
        <p style={{ fontWeight: 700 }}>Insgesamt {total} Sitzplätze. Änderungen gelten sofort für Website und Tischplan.</p>
        <span style={{ display: "flex", gap: ".5rem" }}>
          <button type="button" className="btn soft" onClick={() => { setAreas([...areas, { name: "Neuer Bereich", subtitle: "", stay_minutes: 120, entry: 0, kids_need_seat: 1, kid_optional: 0, bookable: 1, active: 1, tables: [{ label: "T1", seats: 4, active: 1 }] }]); setDirty(true); }}>+ Bereich</button>
          <button type="button" className="btn" onClick={save} disabled={busy || !dirty}>{busy ? "Speichert …" : dirty ? "Speichern" : "Gespeichert"}</button>
        </span>
      </div>

      {areas.map((a, i) => (
        <section className="setup-area" key={a.id ?? `n${i}`} style={a.active ? undefined : { opacity: .6 }}>
          <div className="setup-grid">
            <div className="field"><label>Name</label><input className="input" value={a.name} onChange={(e) => upd(i, (x) => ({ ...x, name: e.target.value }))} /></div>
            <div className="field"><label>Untertitel (Website)</label><input className="input" value={a.subtitle} onChange={(e) => upd(i, (x) => ({ ...x, subtitle: e.target.value }))} /></div>
            <div className="field"><label>Übliche Dauer (Min.)</label><input className="input" type="number" min={30} step={15} value={a.stay_minutes} onChange={(e) => upd(i, (x) => ({ ...x, stay_minutes: Number(e.target.value) }))} /></div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "1.2rem" }}>
            <label className="check"><input type="checkbox" checked={!!a.entry} onChange={(e) => upd(i, (x) => ({ ...x, entry: e.target.checked ? 1 : 0 }))} /><span>Mit Eintritt (wird beim Reservieren bezahlt)</span></label>
            {!!a.entry && <label className="check"><input type="checkbox" checked={!!a.kid_optional} onChange={(e) => upd(i, (x) => ({ ...x, kid_optional: e.target.checked ? 1 : 0 }))} /><span>Auch ohne Kind (5 € Eintritt pro Erwachsenem)</span></label>}
            <label className="check"><input type="checkbox" checked={!!a.kids_need_seat} onChange={(e) => upd(i, (x) => ({ ...x, kids_need_seat: e.target.checked ? 1 : 0 }))} /><span>Kinder brauchen einen eigenen Sitzplatz</span></label>
            <label className="check"><input type="checkbox" checked={!!a.bookable} onChange={(e) => upd(i, (x) => ({ ...x, bookable: e.target.checked ? 1 : 0 }))} /><span>Online reservierbar</span></label>
            <label className="check"><input type="checkbox" checked={!!a.active} onChange={(e) => upd(i, (x) => ({ ...x, active: e.target.checked ? 1 : 0 }))} /><span>Bereich aktiv</span></label>
          </div>
          <span className="lbl">Tische ({a.tables.filter((t) => t.active).length} Tische, {a.tables.filter((t) => t.active).reduce((n, t) => n + t.seats, 0)} Plätze)</span>
          <div className="setup-tables">
            {a.tables.map((t, j) => t.active ? (
              <div key={t.id ?? `n${j}`}>
                <input className="input" value={t.label} aria-label="Tischname" onChange={(e) => upd(i, (x) => ({ ...x, tables: x.tables.map((y, k) => (k === j ? { ...y, label: e.target.value } : y)) }))} />
                <span className="step">
                  <button type="button" aria-label="Ein Platz weniger" disabled={t.seats <= 1} onClick={() => upd(i, (x) => ({ ...x, tables: x.tables.map((y, k) => (k === j ? { ...y, seats: y.seats - 1 } : y)) }))}>−</button>
                  <output aria-label="Plätze">{t.seats}</output>
                  <button type="button" aria-label="Ein Platz mehr" onClick={() => upd(i, (x) => ({ ...x, tables: x.tables.map((y, k) => (k === j ? { ...y, seats: y.seats + 1 } : y)) }))}>+</button>
                </span>
                <button type="button" className="mini bad" aria-label={`Tisch ${t.label} entfernen`} onClick={() => upd(i, (x) => ({ ...x, tables: t.id ? x.tables.map((y, k) => (k === j ? { ...y, active: 0 } : y)) : x.tables.filter((_, k) => k !== j) }))}>×</button>
              </div>
            ) : null)}
            <button type="button" className="mini go" style={{ minHeight: 56 }} onClick={() => upd(i, (x) => {
              const prefix = x.tables.find((t) => t.active)?.label.replace(/\d+$/, "") || x.name.charAt(0).toUpperCase();
              return { ...x, tables: [...x.tables, { label: `${prefix}${x.tables.filter((t) => t.active).length + 1}`, seats: x.tables.at(-1)?.seats ?? 4, active: 1 }] };
            })}>+ Tisch</button>
          </div>
        </section>
      ))}
    </div>
  );
}

/* ───────── Sperrzeiten: Feiern, Kurse, Schließtage ───────── */
type Conflict = { name: string; phone: string; email: string; time: string; date: string; code: string };
const dayText = (d: string) => new Intl.DateTimeFormat("de-AT", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${d}T00:00:00Z`));

function Blocks({ areas, show, reload }: { areas: TArea[]; show: (t: string, bad?: boolean) => void; reload: () => void }) {
  const [list, setList] = useState<TBlock[] | null>(null);
  const [f, setF] = useState({ date: "", from: "09:00", to: "12:00", wholeDay: false, areaId: 0, note: "" });
  const [busy, setBusy] = useState(false);
  const [conflicts, setConflicts] = useState<Conflict[]>([]);

  useEffect(() => { fetch("/api/team/sperrzeiten", { cache: "no-store" }).then((r) => r.json()).then((d) => setList(d.blocks)); }, []);

  const add = async () => {
    setBusy(true);
    const r = await fetch("/api/team/sperrzeiten", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { blocks?: TBlock[]; conflicts?: Conflict[]; error?: string };
    setBusy(false);
    if (!r?.ok || !d.blocks) return show(d?.error ?? "Speichern fehlgeschlagen.", true);
    setList(d.blocks);
    setConflicts(d.conflicts ?? []);
    setF((x) => ({ ...x, note: "" }));
    show("Sperrzeit eingetragen");
    reload();
  };
  const remove = async (id: number) => {
    if (!confirm("Sperrzeit löschen?")) return;
    const r = await fetch(`/api/team/sperrzeiten?id=${id}`, { method: "DELETE" }).catch(() => null);
    if (r?.ok) { setList((await r.json()).blocks); show("Gelöscht"); reload(); }
  };
  const areaName = (id: number | null) => (id === null ? "Ganzer Raum" : areas.find((a) => a.id === id)?.name ?? "–");

  return (
    <div style={{ display: "grid", gap: "1rem" }}>
      <section className="setup-area">
        <h2 style={{ fontSize: "1.3rem" }}>Neue Sperrzeit</h2>
        <p className="dlg-note">Für zugesagte Feiern, Kurse oder Schließtage. In dieser Zeit kann niemand online reservieren. Die Website zeigt nur „nicht verfügbar“ mit Uhrzeit, die Notiz sieht nur das Team.</p>
        <div className="setup-grid">
          <div className="field"><label htmlFor="bl-date">Datum</label><input id="bl-date" className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
          {!f.wholeDay && <>
            <div className="field"><label htmlFor="bl-from">Von</label><input id="bl-from" className="input" type="time" step={900} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>
            <div className="field"><label htmlFor="bl-to">Bis</label><input id="bl-to" className="input" type="time" step={900} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></div>
          </>}
          <div className="field"><label htmlFor="bl-area">Was ist gesperrt?</label>
            <select id="bl-area" className="input" value={f.areaId} onChange={(e) => setF({ ...f, areaId: Number(e.target.value) })}>
              <option value={0}>Ganzer Raum</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="bl-note">Notiz (intern)</label><input id="bl-note" className="input" maxLength={200} placeholder="z. B. Geburtstag Familie M." value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></div>
        </div>
        <label className="check"><input type="checkbox" checked={f.wholeDay} onChange={(e) => setF({ ...f, wholeDay: e.target.checked })} /><span>Ganzer Tag</span></label>
        <button type="button" className="btn" style={{ justifySelf: "start" }} disabled={busy || !f.date} onClick={add}>Sperrzeit eintragen</button>
        {conflicts.length > 0 && (
          <div className="msg" style={{ background: "var(--butter)" }} role="alert">
            <p>Achtung: {conflicts.length} {conflicts.length === 1 ? "Reservierung fällt" : "Reservierungen fallen"} in diese Zeit. Bitte die Gäste kontaktieren und im Tab „Reservierungen“ mit Rückerstattung stornieren:</p>
            <ul style={{ margin: ".5rem 0 0", paddingLeft: "1.2rem" }}>
              {conflicts.map((c) => <li key={c.code}>{dayText(c.date)}, {c.time} Uhr · {c.name} · {c.phone || c.email} · Code {c.code}</li>)}
            </ul>
          </div>
        )}
      </section>

      <section className="t-area">
        <header><h2>Eingetragene Sperrzeiten</h2></header>
        {!list ? <div className="live-skel" style={{ height: 80 }} /> : !list.length ? <p className="empty">Keine Sperrzeiten eingetragen.</p> : (
          <div className="t-list">
            {list.map((b) => (
              <div key={b.id} className="t-row" style={{ gridTemplateColumns: "1fr auto" }}>
                <span className="who">
                  <b>{dayText(b.date)} · {b.wholeDay ? "ganzer Tag" : `${b.from}–${b.to} Uhr`}</b>
                  {b.conflicts > 0 && <span className="badge warn">{b.conflicts} Reservierung{b.conflicts === 1 ? "" : "en"} betroffen</span>}
                  <small>{areaName(b.areaId)}{b.note ? ` · ${b.note}` : ""}</small>
                </span>
                <span className="acts"><button type="button" className="mini bad" onClick={() => remove(b.id)}>Löschen</button></span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
