import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";

// Team-Zugang mit einer gemeinsamen PIN (Umgebungsvariable TEAM_PIN, mind. 6 Zeichen).
// Das Tablet bleibt 30 Tage angemeldet. Neue PIN = alle Geräte abgemeldet.
export const COOKIE = "bibis_team";
const DAYS = 30;

const key = () => {
  const pin = process.env.TEAM_PIN;
  return pin && pin.length >= 6 ? createHash("sha256").update(`bibis-team:${pin}:${process.env.TEAM_SECRET ?? ""}`).digest() : null;
};
const sign = (k: Buffer, exp: number) => createHmac("sha256", k).update(String(exp)).digest("base64url");

export const teamConfigured = () => !!key();

export function checkPin(pin: string) {
  const want = process.env.TEAM_PIN ?? "";
  const a = createHash("sha256").update(pin).digest();
  const b = createHash("sha256").update(want).digest();
  return !!key() && timingSafeEqual(a, b);
}

export function sessionCookie() {
  const k = key()!;
  const exp = Date.now() + DAYS * 864e5;
  return { name: COOKIE, value: `${exp}.${sign(k, exp)}`, httpOnly: true, sameSite: "strict" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: DAYS * 86400 };
}

export async function isTeam() {
  const k = key();
  if (!k) return false;
  const v = (await cookies()).get(COOKIE)?.value ?? "";
  const [exp, sig] = v.split(".");
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const want = Buffer.from(sign(k, Number(exp)));
  const got = Buffer.from(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}
