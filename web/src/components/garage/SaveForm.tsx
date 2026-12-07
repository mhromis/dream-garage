// Save form: inline label + optional note, submits to /api/garage/save.
// The default label ("Attempt N") comes from next-label; the user can
// overwrite it. A short confirmation line stays on screen after save
// until the next interaction.

"use client";

import { useEffect, useState } from "react";

export interface SaveFormProps {
  challengeId: string | null;      // null -> button disabled
  filledSlots: number;             // 0..3; informational (shows warning when < 3)
}

export function SaveForm({ challengeId, filledSlots }: SaveFormProps) {
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState("Attempt 1");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [result, setResult] = useState<{ submission_id: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !challengeId) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch(`/api/garage/save/next-label?challengeId=${encodeURIComponent(challengeId)}`);
        if (!r.ok) return;
        const body = await r.json() as { label?: string };
        if (!cancelled && body.label) setLabel(body.label);
      } catch { /* ignore */ }
    })();
    return () => { cancelled = true; };
  }, [open, challengeId]);

  const disabled = challengeId == null;
  const warnNoTotal = filledSlots < 3;

  const submit = async () => {
    if (!label) return;
    setBusy(true); setStatus(null);
    try {
      const r = await fetch("/api/garage/save", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ label, note: note || null }),
      });
      const body = await r.json() as { ok?: boolean; submission_id?: string; error?: string };
      if (body.ok && body.submission_id) {
        setResult({ submission_id: body.submission_id, label });
        setOpen(false);
        setNote("");
      } else {
        setStatus(body.error ?? "save_failed");
      }
    } catch (e) {
      setStatus((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold tracking-[0.1em] text-white disabled:opacity-40"
        style={{ background: "var(--ink)", transform: "skewX(-12deg)" }}
      >
        <span className="inline-block" style={{ transform: "skewX(12deg)" }}>
          {open ? "CLOSE" : "SAVE"}
        </span>
      </button>
      {open && !disabled && (
        <div className="w-[260px] rounded border border-[color:var(--ink)] bg-white p-2 text-[12px]">
          <label className="block">
            <span className="text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">Label</span>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-0.5 w-full rounded border border-[color:var(--ink)]/30 px-1 py-0.5"
            />
          </label>
          <label className="mt-1 block">
            <span className="text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">Note (optional)</span>
            <textarea
              value={note} rows={2}
              onChange={(e) => setNote(e.target.value)}
              className="mt-0.5 w-full rounded border border-[color:var(--ink)]/30 px-1 py-0.5"
            />
          </label>
          {warnNoTotal && (
            <div className="mt-1 text-[10px] text-amber-800">
              Fewer than 3 cars; saves with no total.
            </div>
          )}
          <button
            type="button" disabled={busy || !label}
            onClick={submit}
            className="mt-2 w-full rounded bg-[color:var(--ink)] px-2 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-white disabled:opacity-40"
          >
            {busy ? "Saving…" : "Submit"}
          </button>
          {status && <div className="mt-1 text-[10px] text-red-700">{status}</div>}
        </div>
      )}
      {result && !open && (
        <div className="text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
          saved as {result.label} · <code>/garages/{result.submission_id}</code>
        </div>
      )}
    </div>
  );
}
