"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { isValidEmail } from "@/lib/site";
import "@/app/booking.css";

type AreaInfo = { id: number; name: string; subtitle: string; stay: number; entry: boolean; kidOptional: boolean; kidsNeedSeat: boolean; capacity: number; maxTable: number };
type Meta = { first: string; last: string; openDays: number[]; payOnline: boolean; maxPeople: number; areas: AreaInfo[] };
type Slot = { time: string; free: number; ok: boolean; blocked?: boolean };

const euro = (c: number) => `${(c / 100).toFixed(2).replace(".", ",").replace(",00", "")} €`;
const utc = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(y, m - 1, dd)); };
const addDays = (d: string, n: number) => { const x = utc(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const fmt = (d: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("de-AT", { timeZone: "UTC", ...o }).format(utc(d));

export default function BookingFlow() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [adults, setAdults] = useState(1);
  const [kids, setKids] = useState(1);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [price, setPrice] = useState(0);
  const [cancelled, setCancelled] = useState(false);
  const [err, setErr] = useState<{ msg: string; field?: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [reload, setReload] = useState(0);
  const dateRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    setCancelled(q.has("abgebrochen"));
    fetch("/api/verfuegbarkeit", { cache: "no-store" })
      .then((r) => r.json())
      .then((m: Meta) => {
        setMeta(m);
        const pre = Number(q.get("bereich"));
        const a = m.areas.find((x) => x.id === pre) ?? (m.areas.length === 1 ? m.areas[0] : null);
        if (a) setAreaId(a.id);
      })
      .catch(() => setLoadErr(true));
  }, []);

  const area = meta?.areas.find((a) => a.id === areaId) ?? null;
  const needKid = !!area?.entry && !area.kidOptional;
  const max = meta?.maxPeople ?? 8;

  useEffect(() => { if (needKid && kids < 1) setKids(1); }, [needKid, kids]);

  // Freie Uhrzeiten nachladen, sobald Bereich, Tag oder Personen sich ändern
  useEffect(() => {
    if (!areaId || !date) { setSlots(null); return; }
    const ctl = new AbortController();
    setSlots(null);
    const t = setTimeout(() => {
      fetch(`/api/verfuegbarkeit?area=${areaId}&date=${date}&adults=${adults}&kids=${kids}`, { cache: "no-store", signal: ctl.signal })
        .then((r) => r.json())
        .then((d: { slots: Slot[]; price: number }) => {
          setSlots(d.slots ?? []);
          setPrice(d.price ?? 0);
          setTime((cur) => (cur && d.slots?.some((s) => s.time === cur && s.ok) ? cur : null));
        })
        .catch(() => {});
    }, 150);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [areaId, date, adults, kids, reload]);

  const days = useMemo(() => {
    if (!meta) return [];
    const out: { d: string; open: boolean }[] = [];
    for (let d = meta.first; d <= meta.last; d = addDays(d, 1)) out.push({ d, open: meta.openDays.includes(utc(d).getUTCDay()) });
    return out;
  }, [meta]);

  const people = adults + kids;
  const seats = area ? adults + (area.kidsNeedSeat ? kids : 0) : adults;
  const tooBig = !!area && seats > area.capacity;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending || !area || !date || !time) return;
    const f = e.currentTarget;
    const v = (n: string) => (f.elements.namedItem(n) as HTMLInputElement | null)?.value.trim() ?? "";
    const consent = (f.elements.namedItem("consent") as HTMLInputElement).checked;
    const focus = (n: string) => (f.elements.namedItem(n) as HTMLElement | null)?.focus();
    if (!v("name")) { setErr({ msg: "Bitte euren Namen eingeben.", field: "name" }); focus("name"); return; }
    if (!isValidEmail(v("email"))) { setErr({ msg: "Bitte eine gültige E-Mail-Adresse eingeben.", field: "email" }); focus("email"); return; }
    if (!consent) { setErr({ msg: "Bitte die Bedingungen bestätigen.", field: "consent" }); focus("consent"); return; }
    setErr(null);
    setSending(true);
    try {
      const r = await fetch("/api/reservierung", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ area: area.id, date, time, adults, kids, name: v("name"), email: v("email"), phone: v("phone"), note: v("note"), consent, website: v("website") }),
      });
      const d = (await r.json().catch(() => ({}))) as { redirect?: string; error?: string; field?: string };
      if (!r.ok || !d.redirect) {
        setErr({ msg: d.error ?? "Das hat leider nicht geklappt. Bitte versucht es noch einmal.", field: d.field });
        if (r.status === 409) { setTime(null); setReload((n) => n + 1); } // Uhrzeiten neu laden
        setSending(false);
        return;
      }
      location.assign(d.redirect);
    } catch {
      setErr({ msg: "Keine Verbindung. Bitte versucht es noch einmal." });
      setSending(false);
    }
  };

  if (loadErr) return <p className="empty">Die Reservierung ist gerade nicht erreichbar. Ruft uns gerne an.</p>;
  if (!meta) return <div className="live-skel" role="status" aria-label="Wird geladen" />;
  if (!meta.areas.length) return <p className="empty">Gerade kann online nicht reserviert werden. Kommt einfach vorbei oder ruft uns an.</p>;

  const step = (n: number, title: string, enabled: boolean, children: React.ReactNode, ref?: React.Ref<HTMLDivElement>) => (
    <div className="bk-step" aria-disabled={!enabled} ref={ref} role="group" aria-labelledby={`st${n}`}>
      <h2 id={`st${n}`}><span aria-hidden="true">{n}</span>{title}</h2>
      {children}
    </div>
  );

  return (
    <form className="bk" onSubmit={submit} noValidate>
      {cancelled && <p className="msg" style={{ background: "var(--butter)" }}>Die Bezahlung wurde abgebrochen, es wurde nichts reserviert. Ihr könnt es einfach noch einmal versuchen.</p>}

      {step(1, "Wo möchtet ihr sitzen?", true, (
        <div className="opts">
          {meta.areas.map((a) => (
            <button type="button" className="opt" key={a.id} aria-pressed={a.id === areaId}
              onClick={() => { setAreaId(a.id); requestAnimationFrame(() => dateRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })); }}>
              <b>{a.name}</b>
              <small>{a.subtitle}</small>
              <small>{a.entry ? (a.kidOptional ? "Eintritt, ohne Kind 5 € pro Erwachsenem" : "Eintritt laut Preisliste") : "kostenlos reservieren"}</small>
            </button>
          ))}
        </div>
      ))}

      {step(2, "Wer kommt mit?", !!area, (
        <>
          <div className="people">
            <Stepper label="Erwachsene" hint={area?.kidsNeedSeat ? "brauchen einen Sitzplatz" : "je ein Sitzplatz"} value={adults} min={1} max={max - kids} set={setAdults} />
            <Stepper label="Kinder" hint={area && !area.kidsNeedSeat ? "spielen, ohne eigenen Sitzplatz" : "0 bis 5 Jahre"} value={kids} min={needKid ? 1 : 0} max={max - adults} set={setKids} />
          </div>
          {tooBig && <p className="err">So viele Plätze hat dieser Bereich nicht. Für große Gruppen schickt uns bitte eine Anfrage.</p>}
          {people >= max && <p className="empty">Mehr als {max} Personen? Schreibt uns, dann planen wir das gemeinsam.</p>}
        </>
      ))}

      {step(3, "An welchem Tag?", !!area && !tooBig, (
        <div className="days" role="group" aria-label="Tag wählen">
          {days.map(({ d, open }) => (
            <button type="button" key={d} className="day" disabled={!open} aria-pressed={d === date} onClick={() => setDate(d)}
              aria-label={`${fmt(d, { weekday: "long", day: "numeric", month: "long" })}${open ? "" : ", geschlossen"}`}>
              <small>{fmt(d, { weekday: "short" })}</small><b>{fmt(d, { day: "numeric" })}</b><span>{fmt(d, { month: "short" })}</span>
            </button>
          ))}
        </div>
      ), dateRef)}

      {step(4, "Um wie viel Uhr kommt ihr?", !!date && !tooBig, (
        !date ? <p className="empty">Bitte zuerst einen Tag wählen.</p>
          : !slots ? <p className="empty" role="status">Freie Zeiten werden geladen …</p>
          : !slots.length ? <p className="empty">An diesem Tag gibt es keine freien Zeiten mehr.</p>
          : slots.every((s) => s.blocked) ? <p className="empty">An diesem Tag ist dieser Bereich nicht verfügbar. Bitte einen anderen Tag wählen.</p>
          : <>
            <div className="times" role="group" aria-label="Uhrzeit wählen">
              {slots.map((s) => (
                <button type="button" key={s.time} className="time" disabled={!s.ok} aria-pressed={s.time === time}
                  onClick={() => { setTime(s.time); requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" })); }}
                  aria-label={`${s.time} Uhr${s.ok ? `, ${s.free} Plätze frei` : s.blocked ? ", nicht verfügbar" : ", ausgebucht"}`}>
                  {s.time}{s.ok && s.free <= seats + 2 ? <small>nur noch {s.free}</small> : null}
                </button>
              ))}
            </div>
            <p className="empty" style={{ fontSize: ".9rem" }}>Die Uhrzeit ist eure Ankunft. Bleibt so lange ihr möchtet, wir planen mit etwa {Math.round((area?.stay ?? 120) / 30) / 2} Stunden.</p>
          </>
      ))}

      {step(5, "Eure Angaben", !!time, (
        <div style={{ display: "grid", gap: ".8rem" }} ref={formRef}>
          <div className="two">
            <div className="field">
              <label htmlFor="bk-name">Name</label>
              <input className="input" id="bk-name" name="name" autoComplete="name" maxLength={120} required aria-invalid={err?.field === "name" || undefined} />
            </div>
            <div className="field">
              <label htmlFor="bk-phone">Telefon <small style={{ fontWeight: 600 }}>(optional)</small></label>
              <input className="input" id="bk-phone" name="phone" type="tel" autoComplete="tel" maxLength={40} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="bk-mail">E-Mail <small style={{ fontWeight: 600 }}>(dorthin kommt die Bestätigung mit QR-Code)</small></label>
            <input className="input" id="bk-mail" name="email" type="email" autoComplete="email" maxLength={200} required aria-invalid={err?.field === "email" || undefined} />
          </div>
          <div className="field">
            <label htmlFor="bk-note">Anmerkung <small style={{ fontWeight: 600 }}>(optional, z. B. Hochstuhl, Kinderwagen)</small></label>
            <input className="input" id="bk-note" name="note" maxLength={500} />
          </div>
          <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-9999px" }} />
        </div>
      ))}

      <div className="bk-sum" aria-live="polite">
        <dl>
          <dt>Bereich</dt><dd>{area?.name ?? "–"}</dd>
          <dt>Wann</dt><dd>{date ? `${fmt(date, { weekday: "long", day: "numeric", month: "long" })}${time ? `, ${time} Uhr` : ""}` : "–"}</dd>
          <dt>Personen</dt><dd>{adults} {adults === 1 ? "Erwachsener" : "Erwachsene"}{kids ? `, ${kids} ${kids === 1 ? "Kind" : "Kinder"}` : ""}</dd>
        </dl>
        {area?.entry ? <>
          <div className="sum">
            <span style={{ fontWeight: 800 }}>{meta.payOnline ? "Eintritt, jetzt zu bezahlen" : "Eintritt, vor Ort zu bezahlen"}</span>
            <b>{euro(price)}</b>
          </div>
          <p style={{ fontWeight: 600, fontSize: ".9rem" }}>Essen und Trinken zahlt ihr vor Ort.</p>
        </> : area ? <p style={{ fontWeight: 700 }}>Die Reservierung ist kostenlos. Essen und Trinken zahlt ihr vor Ort.</p> : null}
        <ul className="rules">
          <li>Euer Platz wird 15 Minuten ab der reservierten Zeit gehalten.</li>
          {area?.entry ? <>
            <li>Kostenlos stornieren bis 24 Stunden vorher, das Geld kommt zurück.</li>
            <li>Später oder bei Nichterscheinen gibt es leider keine Rückerstattung.</li>
          </> : <li>Falls ihr doch nicht kommt, storniert bitte über den Link in der Bestätigung.</li>}
        </ul>
        <label className="check">
          <input type="checkbox" name="consent" aria-invalid={err?.field === "consent" || undefined} />
          <span>Ich akzeptiere die <a href="/reservierungsbedingungen" target="_blank">Reservierungsbedingungen</a> und habe die <a href="/datenschutz" target="_blank">Datenschutzerklärung</a> gelesen.</span>
        </label>
        {err && <p className="err" role="alert">{err.msg}</p>}
        <button className="btn" type="submit" disabled={!time || sending || tooBig}>
          {sending ? "Einen Moment …" : meta.payOnline && price > 0 ? `Weiter zur Bezahlung · ${euro(price)}` : "Verbindlich reservieren"}
        </button>
      </div>
    </form>
  );
}

function Stepper({ label, hint, value, min, max, set }: { label: string; hint: string; value: number; min: number; max: number; set: (n: number) => void }) {
  return (
    <div className="row">
      <span>{label}<small>{hint}</small></span>
      <div className="step">
        <button type="button" aria-label={`${label}: eine Person weniger`} disabled={value <= min} onClick={() => set(Math.max(min, value - 1))}>−</button>
        <output aria-label={label}>{value}</output>
        <button type="button" aria-label={`${label}: eine Person mehr`} disabled={value >= max} onClick={() => set(Math.min(max, value + 1))}>+</button>
      </div>
    </div>
  );
}
