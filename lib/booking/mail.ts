import "server-only";
import { mailConfig } from "@/lib/mailer";
import { SITE } from "@/lib/site";
import { getArea, markMailed, type Booking } from "./core";
import { qrPng } from "./qr";
import { dateText, timeText } from "./time";

export const bookingUrl = (base: string, b: Booking) => `${base}/reservierung/${b.token}`;
export const euro = (cents: number) => `${(cents / 100).toFixed(2).replace(".", ",").replace(",00", "")} €`;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Bestätigung mit QR-Code an den Gast. Fehler werden nur geloggt, die Buchung bleibt gültig. */
export async function sendConfirmation(b: Booking, base: string) {
  const mail = mailConfig();
  if (!mail || !b.email || b.mailed) return;
  const area = getArea(b.area_id);
  const url = bookingUrl(base, b);
  const when = `${dateText(b.start_at)}, ${timeText(b.start_at)} Uhr`;
  const people = `${b.adults} ${b.adults === 1 ? "Erwachsener" : "Erwachsene"}${b.kids ? `, ${b.kids} ${b.kids === 1 ? "Kind" : "Kinder"}` : ""}`;
  const cancelNote = b.price_cents > 0 ? "Kostenlos stornieren bis 24 Stunden vorher." : "Falls ihr doch nicht kommt, storniert bitte über diesen Link.";
  const pay = b.paid ? `Bezahlt: ${euro(b.price_cents)}` : b.price_cents ? `Eintritt vor Ort: ${euro(b.price_cents)}` : "";

  const text = [
    `Hallo ${b.name},`,
    "",
    "eure Reservierung bei BiBi's playcafé ist bestätigt.",
    "",
    `Wann:     ${when}`,
    `Bereich:  ${area?.name ?? ""}`,
    `Personen: ${people}`,
    `Code:     ${b.code}`,
    pay,
    "",
    "Zeigt beim Ankommen einfach den QR-Code in dieser Mail oder sagt euren Namen.",
    "Euer Platz wird 15 Minuten ab der reservierten Zeit gehalten. Bleibt so lange ihr möchtet.",
    "",
    `Reservierung ansehen oder stornieren: ${url}`,
    cancelNote,
    "",
    `Reservierungsbedingungen: ${base}/reservierungsbedingungen`,
    "",
    `Bis bald!\n${SITE.name}\n${SITE.phoneDisplay}`,
  ].filter((l) => l !== null).join("\n");

  const row = (k: string, v: string) => `<tr><td style="padding:4px 16px 4px 0;color:#54565F">${k}</td><td style="padding:4px 0;font-weight:700">${esc(v)}</td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;background:#F7F1EA;font-family:Arial,sans-serif;color:#2F3138">
<div style="max-width:520px;margin:0 auto;padding:24px">
  <div style="background:#FBF6EF;border-radius:24px;padding:28px">
    <p style="margin:0 0 6px;font-size:14px;color:#54565F">BiBi's playcafé</p>
    <h1 style="margin:0 0 16px;font-size:24px">Eure Reservierung ist bestätigt</h1>
    <p style="margin:0 0 16px">Hallo ${esc(b.name)}, wir freuen uns auf euch!</p>
    <table style="border-collapse:collapse;margin-bottom:20px">${row("Wann", when)}${row("Bereich", area?.name ?? "")}${row("Personen", people)}${row("Code", b.code)}${pay ? row(b.paid ? "Eintritt bezahlt" : "Eintritt vor Ort", euro(b.price_cents)) : ""}</table>
    <div style="text-align:center;background:#fff;border-radius:18px;padding:16px">
      <img src="cid:qr" width="200" height="200" alt="QR-Code eurer Reservierung" style="display:inline-block">
      <p style="margin:8px 0 0;font-size:14px;color:#54565F">Beim Ankommen zeigen oder einfach euren Namen sagen.</p>
    </div>
    <p style="margin:20px 0 0;font-size:14px;color:#54565F">Euer Platz wird 15 Minuten ab der reservierten Zeit gehalten. Bleibt so lange ihr möchtet.</p>
    <p style="margin:20px 0 0"><a href="${esc(url)}" style="display:inline-block;background:#EC9B86;color:#2F3138;font-weight:700;text-decoration:none;padding:12px 20px;border-radius:999px">Reservierung ansehen</a></p>
    <p style="margin:12px 0 0;font-size:13px;color:#54565F">${cancelNote} <a href="${esc(base)}/reservierungsbedingungen" style="color:#A64E39">Reservierungsbedingungen</a></p>
  </div>
  <p style="font-size:12px;color:#54565F;text-align:center;margin-top:16px">${esc(SITE.name)} · Handelskai 94–96, 1200 Wien · ${esc(SITE.phoneDisplay)}</p>
</div></body></html>`;

  try {
    await mail.transport.sendMail({
      from: { name: SITE.name, address: mail.user },
      to: { name: b.name, address: b.email },
      replyTo: mail.to,
      subject: `Reservierung bestätigt: ${when}`,
      text,
      html,
      attachments: [{ filename: "reservierung-qr.png", content: await qrPng(url), cid: "qr" }],
    });
    markMailed(b.id);
  } catch (err) {
    console.error("[reservierung] Bestätigung nicht gesendet:", err instanceof Error ? err.message : err);
  }
}
