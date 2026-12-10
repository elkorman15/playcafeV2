import type { Metadata } from "next";
import TeamApp, { TeamLogin } from "@/components/team/TeamApp";
import { isTeam, teamConfigured } from "@/lib/booking/auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team", robots: { index: false, follow: false } };

// Tablet am Eingang: Tischplan, Check-in, Gäste ohne Reservierung, Einrichtung der Tische.
export default async function Page() {
  return (await isTeam()) ? <TeamApp /> : <TeamLogin configured={teamConfigured()} />;
}
