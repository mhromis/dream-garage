// VIN prompt (D40 restyle). Shown after a block / manual-only /
// no-VIN result. Keeps the original link visible so the user has
// context. On submit, the parent re-calls the pipeline with both link
// and VIN (intakeMode "link+vin").

"use client";

import { useState } from "react";

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/i;

function truncate(s: string, n = 72): string {
  return s.length <= n ? s : `${s.slice(0, n)}...`;
}

export function VinPrompt({
  originalLink,
  disabled,
  message,
  onSubmit,
  onCancel,
}: {
  originalLink: string;
  disabled?: boolean;
  message?: string;
  onSubmit: (vin: string) => void;
  onCancel: () => void;
}) {
  const [vin, setVin] = useState("");
  const normalized = vin.trim().toUpperCase();
  const canSubmit = !disabled && VIN_RE.test(normalized);

  return (
    <div className="flex flex-grow flex-col gap-3">
      <div className="font-[family-name:var(--font-display)] text-[30px] font-bold italic uppercase leading-[1] text-[color:var(--ink)]">
        Locked:
        <br />
        <span style={{ color: "var(--s3)" }}>VIN needed</span>
      </div>
      <p className="text-[14px] leading-[1.5] text-[color:var(--ink-soft)]">
        {message ?? "This site blocks us from reading the page. Drop in the VIN from the page to unlock this car."}
      </p>
      {originalLink && (
        <div className="text-[12px] text-[color:var(--ink-muted)]">
          Your link:&nbsp;
          <span className="font-mono text-[color:var(--ink-soft)]">{truncate(originalLink)}</span>
        </div>
      )}

      <label className="mt-auto flex flex-col gap-1">
        <span className="font-[family-name:var(--font-display)] text-[11px] tracking-[0.12em] text-[color:var(--ink-muted)]">
          VIN
        </span>
        <input
          className="h-11 bg-white px-3 font-[family-name:var(--font-display)] text-[15px] uppercase tracking-[0.04em] text-[color:var(--ink)] placeholder:text-[color:var(--ink-muted)] disabled:bg-gray-50"
          style={{ border: "1.5px solid var(--ink)" }}
          placeholder="17 characters"
          value={vin}
          disabled={disabled}
          onChange={(e) => setVin(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && canSubmit) onSubmit(normalized);
          }}
          maxLength={17}
          autoFocus
        />
      </label>

      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="font-[family-name:var(--font-display)] text-[12px] uppercase tracking-[0.1em] text-[color:var(--ink-muted)] hover:text-[color:var(--ink)]"
        >
          Cancel
        </button>
        <button
          type="button"
          className="h-12 px-6 font-[family-name:var(--font-display)] text-[15px] font-bold tracking-[0.1em] text-white disabled:opacity-50"
          style={{
            background: "var(--s3)",
            clipPath: "polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)",
          }}
          disabled={!canSubmit}
          onClick={() => onSubmit(normalized)}
        >
          UNLOCK
        </button>
      </div>
    </div>
  );
}
