import { NextResponse } from "next/server";
import { liveStatus } from "@/lib/booking/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Öffentlich: nur Summen pro Bereich, keine Namen und keine Tische.
export function GET() {
  return NextResponse.json(liveStatus(), { headers: { "Cache-Control": "no-store" } });
}
