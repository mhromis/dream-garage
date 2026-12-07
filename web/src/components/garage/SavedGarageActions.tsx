// Load into garage + Delete buttons for /garages/<id>. Confirms before
// overwriting a non-empty draft; confirms before deleting.

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function SavedGarageActions({ submissionId }: { submissionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadInto = async () => {
    setError(null); setBusy(true);
    try {
      // First check whether the current draft is empty.
      const draft = await fetch("/api/garage").then((r) => r.json());
      const hasFilled = Array.isArray(draft.slots) && draft.slots.some((s: unknown) =>
        s && typeof s === "object" && (s as { kind?: string }).kind === "filled");
      let force = false;
      if (hasFilled) {
        const ok = window.confirm("Replace current garage with this saved attempt?");
        if (!ok) { setBusy(false); return; }
        force = true;
      }
      const r = await fetch("/api/garage/load-saved", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ submission_id: submissionId, force }),
      });
      const body = await r.json();
      if (!r.ok || !body.ok) throw new Error(body.error ?? `http ${r.status}`);
      router.push("/");
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };

  const del = async () => {
    const ok = window.confirm("Delete this saved attempt? This cannot be undone.");
    if (!ok) return;
    setError(null); setBusy(true);
    try {
      const r = await fetch(`/api/garage/history/${submissionId}`, { method: "DELETE" });
      const body = await r.json();
      if (!r.ok || !body.ok) throw new Error(body.error ?? `http ${r.status}`);
      router.push("/history");
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  };

  return (
    <div className="flex items-center gap-2">
      <button type="button" disabled={busy} onClick={loadInto}
        className="px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold tracking-[0.1em] uppercase text-white disabled:opacity-40"
        style={{ background: "var(--ink)", transform: "skewX(-12deg)" }}>
        <span className="inline-block" style={{ transform: "skewX(12deg)" }}>Load into garage</span>
      </button>
      <button type="button" disabled={busy} onClick={del}
        className="px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold tracking-[0.1em] uppercase disabled:opacity-40"
        style={{ border: "1px solid var(--ink)", transform: "skewX(-12deg)" }}>
        <span className="inline-block" style={{ transform: "skewX(12deg)" }}>Delete</span>
      </button>
      {error && <span className="text-[11px] text-red-700">{error}</span>}
    </div>
  );
}
