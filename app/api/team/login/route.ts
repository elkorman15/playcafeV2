import { NextResponse } from "next/server";
import { COOKIE, checkPin, sessionCookie, teamConfigured } from "@/lib/booking/auth";
import { fail, limited, sameOrigin } from "@/lib/booking/guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!sameOrigin(req)) return fail("Ungültige Herkunft.", 403);
  if (!teamConfigured()) return fail("TEAM_PIN ist noch nicht gesetzt (mind. 6 Zeichen, in Coolify unter Environment Variables).", 503);
  if (limited(req, "login", 8, 15 * 60_000)) return fail("Zu viele Versuche. Bitte 15 Minuten warten.", 429);
  const { pin } = (await req.json().catch(() => ({}))) as { pin?: string };
  if (typeof pin !== "string" || !checkPin(pin)) return fail("PIN stimmt nicht.", 401);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(sessionCookie());
  return res;
}

export function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
