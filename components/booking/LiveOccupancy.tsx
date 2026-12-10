"use client";
import { useEffect, useState } from "react";
import { level } from "@/lib/booking/level";
import { vars } from "@/lib/css";
import "@/app/booking.css";

type Live = {
  open: boolean; updatedAt: number; nextOpen: number | null;
  areas: { id: number; name: string; subtitle: string; bookable: boolean; capacity: number; percent: number; freeSeats: number; freeTables: number; tables: number; forecast: { label: string; percent: number; blocked: boolean }[];
    blockedNow: boolean; blockedUntil: string | null; upcomingBlocks: { from: string; to: string | null }[] }[];
};

const R = 52;
const C = 2 * Math.PI * R;
const fmtTime = (ms: number) => new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", hour: "2-digit", minute: "2-digit" }).format(ms);
const fmtDay = (ms: number) => new Intl.DateTimeFormat("de-AT", { timeZone: "Europe/Vienna", weekday: "long" }).format(ms);

/** Live-Auslastung pro Bereich, aktualisiert sich alle 30 Sekunden (nur solange die Seite sichtbar ist). */
export default function LiveOccupancy({ compact = false }: { compact?: boolean }) {
  const [data, setData] = useState<Live | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let alive = true;
    const load = async () => {
      clearTimeout(timer);
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch("/api/auslastung", { cache: "no-store" });
          if (!r.ok) throw new Error();
          if (alive) { setData(await r.json()); setFailed(false); }
        } catch { if (alive) setFailed(true); }
      }
      timer = setTimeout(load, 30_000);
    };
    load();
    const onVis = () => document.visibilityState === "visible" && load();
    document.addEventListener("visibilitychange", onVis);
    return () => { alive = false; clearTimeout(timer); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  if (!data) {
    return failed
      ? <p className="live-note">Die Live-Auslastung ist gerade nicht erreichbar.</p>
      : <div className="live-skel" aria-label="Auslastung wird geladen" role="status" />;
  }

  return (
    <div className="live-card">
      <div className="live-top">
        <span className={`live-pill${data.open ? "" : " off"}`}>
          <i aria-hidden="true" />
          {data.open ? `live · Stand ${fmtTime(data.updatedAt)} Uhr` : `Gerade geschlossen · wieder offen ${fmtDay(data.nextOpen!)} ab ${fmtTime(data.nextOpen!)} Uhr`}
        </span>
      </div>
      <div className="live-grid">
        {data.areas.map((a) => {
          const lv = a.blockedNow ? { label: "Nicht verfügbar", color: "var(--greige)", say: `Gerade nicht verfügbar${a.blockedUntil ? `, wieder ab ${a.blockedUntil} Uhr` : " für heute"}.` } : level(a.percent);
          return (
            <article className="live-area" key={a.id} style={vars({ "--lvl": lv.color })}>
              <h3>{a.name}</h3>
              {a.subtitle && <p className="sub">{a.subtitle}</p>}
              {data.open && a.blockedNow && <><span className="lvl">{lv.label}</span><p className="say">{lv.say}</p></>}
              {data.open && !a.blockedNow && <>
                <div className="ring" role="img" aria-label={`${a.percent} Prozent belegt`}>
                  <svg viewBox="0 0 120 120" aria-hidden="true">
                    <circle className="track" cx="60" cy="60" r={R} />
                    <circle className="val" cx="60" cy="60" r={R} strokeDasharray={C} strokeDashoffset={C * (1 - a.percent / 100)} />
                  </svg>
                  <span className="num" aria-hidden="true"><b>{a.percent}%</b><small>belegt</small></span>
                </div>
                <span className="lvl">{lv.label}</span>
                {!compact && <p className="say">{lv.say}</p>}
                <p className="free">
                  {a.freeSeats === 0 ? "Kein Platz frei" : `${a.freeSeats} ${a.freeSeats === 1 ? "Platz" : "Plätze"} frei`}
                  {a.freeTables > 0 && a.freeSeats > 0 ? ` · ${a.freeTables} ${a.freeTables === 1 ? "Tisch" : "Tische"} ganz frei` : ""}
                </p>
              </>}
              {a.upcomingBlocks.map((b) => (
                <p key={b.from} className="free" style={{ color: "var(--coral-ink)" }}>{data.open ? "Heute" : "Nächster Öffnungstag"} {b.to ? `${b.from}–${b.to} Uhr` : `ab ${b.from} Uhr`} nicht verfügbar</p>
              ))}
              {a.forecast.length > 0 && (
                <div className="next">
                  <p>{data.open ? "Nächste Stunden" : "Bereits reserviert"}</p>
                  <ul>
                    {a.forecast.map((f) => (
                      <li key={f.label} style={vars({ "--lvl": f.blocked ? "var(--greige)" : level(f.percent).color, "--w": f.blocked ? "100%" : `${Math.max(2, f.percent)}%` })}>
                        <span>{f.label}</span><span>{f.blocked ? "nicht verfügbar" : `${f.percent} %`}</span>
                        <span className="bar" aria-hidden="true"><i /></span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {a.bookable && !compact && <a className="btn soft" href={`/reservieren?bereich=${a.id}`}>Platz reservieren</a>}
            </article>
          );
        })}
      </div>
      <p className="live-note">Die Prozentzahl zeigt, wie viele Sitzplätze gerade belegt sind. Die nächsten Stunden enthalten Reservierungen und Gäste, die schon da sind.</p>
    </div>
  );
}
