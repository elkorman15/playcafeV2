import "server-only";
import QRCode from "qrcode";

/** QR-Code als SVG-Markup (für Seiten) und als PNG (für E-Mails). Inhalt ist nur der Link zur Reservierung. */
export const qrSvg = (text: string) => QRCode.toString(text, { type: "svg", margin: 1, color: { dark: "#2F3138", light: "#FFFFFF" }, errorCorrectionLevel: "M" });
export const qrPng = (text: string) => QRCode.toBuffer(text, { type: "png", margin: 2, width: 360, color: { dark: "#2F3138", light: "#FFFFFF" }, errorCorrectionLevel: "M" });
