// CountButton: one-click Marketcheck count for a generation. Visible
// only on a catalog hit when no commonness snapshot exists yet. Hidden
// when LIVE_CALLS is off, Marketcheck is disabled, or the cap is 0.
// On success, parent patches the card's catalog.commonness in place.

"use client";

import { useEffect, useState } from "react";

interface Status {
  enabled: boolean;
  remainingToday: number;
  remainingThisMonth: number;
  liveCalls: boolean;
}

let cachedStatus: Status | null = null;
let inflight: Promise<Status> | null = null;
async function loadStatus(): Promise<Status> {
  if (cachedStatus) return cachedStatus;
  if (inflight) return inflight;
  inflight = (async () => {
    try {
      const resp = await fetch("/api/marketcheck/status", { cache: "no-store" });
      if (!resp.ok) throw new Error("status http");
      cachedStatus = (await resp.json()) as Status;
      return cachedStatus;
    } catch {
      cachedStatus = { enabled: false, remainingToday: 0, remainingThisMonth: 0, liveCalls: false };
      return cachedStatus;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export interface CommonnessPatch {
  snapshotId: number;
  activeCount: number;
  asOf: string;
  status: "ok" | "suspect_zero";
  source: string;
  matchedBy: "generation_id" | "query_fields";
}

interface SnapshotResponseRow {
  id: number;
  active_count: number;
  as_of: string;
  status: "ok" | "suspect_zero" | "error";
  source: string;
  generation_id: number | null;
}

// Pure response -> patch mapping so it can be unit-tested.
export function mapCountResponseToPatch(snap: SnapshotResponseRow): CommonnessPatch | null {
  if (snap.status !== "ok" && snap.status !== "suspect_zero") return null;
  return {
    snapshotId: snap.id,
    activeCount: snap.active_count,
    asOf: snap.as_of,
    status: snap.status,
    source: snap.source,
    matchedBy: snap.generation_id != null ? "generation_id" : "query_fields",
  };
}

export function CountButton({
  variantId,
  onCounted,
}: {
  variantId: number;
  onCounted: (patch: CommonnessPatch) => void;
}) {
  const [status, setStatus] = useState<Status | null>(cachedStatus);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadStatus().then((s) => { if (active) setStatus(s); });
    return () => { active = false; };
  }, []);

  if (!status) return null;
  if (!status.enabled || !status.liveCalls) return null;
  const capHit = status.remainingToday <= 0 || status.remainingThisMonth <= 0;

  async function onClick() {
    setBusy(true);
    setMessage(null);
    try {
      const resp = await fetch("/api/commonness/count", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ variantId }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        if (data?.error === "cap_reached") {
          setMessage(`count limit reached (${data.cap}); try again later`);
          cachedStatus = null;
        } else if (data?.error === "live_calls_off") {
          setMessage("LIVE_CALLS=0");
        } else if (data?.error === "marketcheck_disabled") {
          setMessage("Marketcheck key not set");
        } else if (data?.error === "count_failed") {
          setMessage(`count failed (${data.kind ?? "unknown"})`);
        } else {
          setMessage("count failed");
        }
        return;
      }
      const snap = data.snapshot as SnapshotResponseRow;
      const patch = mapCountResponseToPatch(snap);
      if (!patch) {
        setMessage("count returned no usable value");
        return;
      }
      onCounted(patch);
      setMessage(
        patch.status === "suspect_zero" ? "zero (suspect)"
        : data.cached ? `${patch.activeCount} active (cached)`
        : `${patch.activeCount} active`,
      );
      if (!data.cached) {
        cachedStatus = null;
        loadStatus().then((s) => setStatus(s));
      }
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || capHit;
  const label = busy ? "COUNTING…" : capHit ? "COUNT (CAP)" : "COUNT LISTINGS";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        title={`remaining today ${status.remainingToday}, month ${status.remainingThisMonth}`}
        className="px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold tracking-[0.1em] text-white disabled:opacity-50"
        style={{
          background: "var(--ink)",
          transform: "skewX(-12deg)",
        }}
      >
        <span className="inline-block" style={{ transform: "skewX(12deg)" }}>{label}</span>
      </button>
      {message && <span className="text-[10px] text-[color:var(--ink-muted)]">{message}</span>}
    </div>
  );
}
