"use client";
import { useState } from "react";

export default function CancelButton({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const cancel = async () => {
    if (!confirm("Reservierung wirklich stornieren?")) return;
    setBusy(true);
    setErr("");
    const r = await fetch(`/api/reservierung/${token}`, { method: "POST" }).catch(() => null);
    const d = (await r?.json().catch(() => ({}))) as { error?: string } | undefined;
    if (r?.ok) location.reload();
    else { setErr(d?.error ?? "Das hat nicht geklappt."); setBusy(false); }
  };
  return (
    <>
      <button type="button" className="btn soft" onClick={cancel} disabled={busy} style={{ color: "var(--ink)" }}>{busy ? "Einen Moment …" : "Kostenlos stornieren"}</button>
      {err && <p className="err" role="alert" style={{ marginTop: ".6rem" }}>{err}</p>}
    </>
  );
}
