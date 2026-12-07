// Paste box for an empty bay (D40 restyle). Detects whether the input
// is a 17-char VIN or a URL, shows a small label underneath, and
// disables ADD on invalid input. Client-side validation is advisory;
// the server guard is authoritative.

"use client";

import { useState } from "react";

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/i;

function classify(input: string): "empty" | "vin" | "url" | "invalid" {
  const t = input.trim();
  if (!t) return "empty";
  if (VIN_RE.test(t)) return "vin";
  try {
    const u = new URL(t);
    if (u.protocol === "http:" || u.protocol === "https:") return "url";
  } catch {}
  return "invalid";
}

export function PasteBox({
  placeholder = "Paste a listing link or a VIN",
  disabled = false,
  onAdd,
}: {
  placeholder?: string;
  disabled?: boolean;
  onAdd: (input: string, kind: "vin" | "url") => void;
}) {
  const [value, setValue] = useState("");
  const kind = classify(value);
  const canAdd = !disabled && (kind === "vin" || kind === "url");

  return (
    <div className="flex flex-grow flex-col gap-4">
      <div className="font-[family-name:var(--font-display)] text-[20px] font-bold italic uppercase leading-none text-[color:var(--ink)]">
        Add a car
      </div>
      <p className="text-sm leading-[1.5] text-[color:var(--ink-soft)]">
        Paste a listing URL or a 17-character VIN. We pick up year, make,
        model, price and safety data from the real sources.
      </p>

      <label className="mt-auto flex flex-col gap-1">
        <span className="font-[family-name:var(--font-display)] text-[11px] tracking-[0.12em] text-[color:var(--ink-muted)]">
          LINK OR VIN
        </span>
        <input
          className="h-11 bg-white px-3 font-[family-name:var(--font-display)] text-[15px] text-[color:var(--ink)] placeholder:text-[color:var(--ink-muted)] disabled:bg-gray-50"
          style={{ border: "1.5px solid var(--ink)" }}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && canAdd) onAdd(value.trim(), kind === "vin" ? "vin" : "url");
          }}
        />
      </label>

      <div className="flex items-baseline justify-between">
        <span className="text-[11px] text-[color:var(--ink-muted)]">
          {kind === "empty" && "Link or 17-character VIN."}
          {kind === "vin" && "Detected: VIN"}
          {kind === "url" && "Detected: listing URL"}
          {kind === "invalid" && (
            <span style={{ color: "var(--s3)" }}>That isn&apos;t a VIN or a valid URL.</span>
          )}
        </span>
        <button
          type="button"
          className="h-12 px-6 font-[family-name:var(--font-display)] text-[15px] font-bold tracking-[0.1em] text-white disabled:opacity-50"
          style={{
            background: "var(--ink)",
            clipPath: "polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)",
          }}
          disabled={!canAdd}
          onClick={() => onAdd(value.trim(), kind === "vin" ? "vin" : "url")}
        >
          ADD
        </button>
      </div>
    </div>
  );
}
