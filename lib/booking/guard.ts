import "server-only";
import { NextResponse } from "next/server";
import { SITE_URL } from "@/lib/site";

// Gemeinsame Schutzmaßnahmen für die Formular-Endpunkte (wie bei /api/anfrage).
const hits = new Map<string, number[]>();

export function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "";
}

/** true, wenn diese IP im Zeitfenster schon zu oft da war. */
export function limited(req: Request, bucket: string, limit: number, windowMs: number) {
  const ip = clientIp(req);
  if (!ip) return false;
  const k = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
  list.push(now);
  hits.set(k, list);
  if (hits.size > 5000) hits.clear();
  return list.length > limit;
}

export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  return !origin || !host || new URL(origin).host === host || origin === SITE_URL;
}

export const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

export const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n]+/g, " ").trim().slice(0, max) : "");
export const int = (v: unknown, min: number, max: number) => Math.min(max, Math.max(min, Math.trunc(Number(v)) || 0));

/** Basis-URL für Links (hinter Coolify/Traefik aus den Weiterleitungs-Headern). */
export function baseUrl(req: Request) {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  return host ? `${proto}://${host}` : SITE_URL;
}
