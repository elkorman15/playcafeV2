import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

// Stripe ohne SDK: drei einfache Aufrufe über die REST-API.
//   STRIPE_SECRET_KEY      sk_live_… bzw. sk_test_… (Stripe-Dashboard → Entwickler → API-Schlüssel)
//   STRIPE_WEBHOOK_SECRET  whsec_… (Stripe-Dashboard → Entwickler → Webhooks → Endpunkt)
// Ohne STRIPE_SECRET_KEY werden Reservierungen ohne Online-Zahlung bestätigt (Zahlung vor Ort).
const API = "https://api.stripe.com/v1";

export const stripeEnabled = () => !!process.env.STRIPE_SECRET_KEY;

async function call<T>(method: "GET" | "POST", path: string, params?: Record<string, string | number>): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      ...(params ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: params ? new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])) : undefined,
    cache: "no-store",
  });
  const data = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Stripe: ${data.error?.message ?? res.status}`);
  return data;
}

export type CheckoutSession = { id: string; url: string; payment_status: string; payment_intent: string | null; status: string; metadata?: Record<string, string> };

export function createCheckout(o: { bookingId: number; amountCents: number; title: string; description: string; email: string; successUrl: string; cancelUrl: string }) {
  return call<CheckoutSession>("POST", "/checkout/sessions", {
    mode: "payment",
    locale: "de",
    customer_email: o.email,
    "line_items[0][quantity]": 1,
    "line_items[0][price_data][currency]": "eur",
    "line_items[0][price_data][unit_amount]": o.amountCents,
    "line_items[0][price_data][product_data][name]": o.title,
    "line_items[0][price_data][product_data][description]": o.description,
    "metadata[booking]": o.bookingId,
    "payment_intent_data[metadata][booking]": o.bookingId,
    expires_at: Math.floor(Date.now() / 1000) + 31 * 60, // Stripe erlaubt mindestens 30 Minuten
    success_url: o.successUrl,
    cancel_url: o.cancelUrl,
  });
}

export const getCheckout = (id: string) => call<CheckoutSession>("GET", `/checkout/sessions/${encodeURIComponent(id)}`);

export const refund = (paymentIntent: string) => call<{ id: string; status: string }>("POST", "/refunds", { payment_intent: paymentIntent });

/** Prüft die Signatur eines Stripe-Webhooks (Header „Stripe-Signature“). */
export function verifyWebhook(body: string, header: string | null, toleranceSec = 300) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || !sigs.length || Math.abs(Date.now() / 1000 - Number(t)) > toleranceSec) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${body}`, "utf8").digest("hex"));
  return sigs.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), expected));
}
