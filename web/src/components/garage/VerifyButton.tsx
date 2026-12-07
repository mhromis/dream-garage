// VerifyButton: one-click Marketcheck verify for a single VIN. Hidden
// when the server reports marketcheck_disabled or either cap is 0.
// The server returns a PricePatch; this component hands it up so the
// parent applies it in memory and then saves through /api/garage.

"use client";

import { useEffect, useState } from "react";
import type { Car } from "@/lib/car/types";
import type { PricePatch } from "@/lib/marketcheck/apply";

interface Status {
  enabled: boolean;
  remainingToday: number;
  remainingThisMonth: number;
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
      cachedStatus = await resp.json();
      return cachedStatus!;
    } catch {
      cachedStatus = { enabled: false, remainingToday: 0, remainingThisMonth: 0 };
      return cachedStatus;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function VerifyButton({ car, onPatch }: { car: Car; onPatch: (patch: PricePatch) => void }) {
  const [status, setStatus] = useState<Status | null>(cachedStatus);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    loadStatus().then((s) => { if (active) setStatus(s); });
    return () => { active = false; };
  }, []);

  if (!status) return null;
  if (!status.enabled) return null;
  const capHit = status.remainingToday <= 0 || status.remainingThisMonth <= 0;

  async function onClick() {
    setBusy(true);
    setMessage(null);
    try {
      const pageLinkHost = hostOf(car.finalLink);
      const resp = await fetch("/api/verify-price", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vin: car.vin, pageLinkHost, car }),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        if (data?.error === "cap_reached") {
          setMessage(`verify limit reached (${data.cap}); try again later`);
          cachedStatus = null;                   // force refresh
        } else if (data?.error === "marketcheck_disabled") {
          setMessage("Marketcheck key not set");
        } else {
          setMessage("verify failed");
        }
        return;
      }
      onPatch(data.patch as PricePatch);
      // Success shows on the card's single Verify status label; only an
      // inactive listing (still a result, not a status) gets a note.
      setMessage(data.listingInactive ? "listing inactive" : null);
      // Refresh status after a live call.
      if (!data.cached) {
        cachedStatus = null;
        loadStatus().then((s) => setStatus(s));
      }
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || capHit;
  const label = busy ? "VERIFYING…" : capHit ? "VERIFY (CAP)" : "VERIFY";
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

function hostOf(link: string | undefined | null): string | null {
  if (!link) return null;
  try { return new URL(link).hostname; } catch { return null; }
}
