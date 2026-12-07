// Boost-meter budget panel (D40). Left: slanted week banner + italic
// challenge headline + slash-separated subtitle. Right: navy panel
// with bottom-right 18px cut corner, 12 slanted meter segments. White
// = spent, gold = last stretch before the limit, meter-empty =
// remaining. Red = over budget.
//
// The challenge headline and subtitle are static placeholders for
// v0.1 (D38: no scoring yet). Only the budget number is interactive.

"use client";

import { useEffect, useRef, useState } from "react";
import { summarize, usd } from "@/lib/garage/format";
import type { GarageState } from "@/lib/garage/types";

const TOTAL_SEGMENTS = 12;
const GOLD_WARNING_TAIL = 2; // last N filled segments render gold

interface SegmentState {
  filled: number;      // 0..12
  over: boolean;
}

function segmentState(overall: number, budget: number | null): SegmentState {
  if (budget === null || budget <= 0 || overall <= 0) {
    return { filled: 0, over: false };
  }
  const ratio = overall / budget;
  if (ratio > 1) return { filled: TOTAL_SEGMENTS, over: true };
  return { filled: Math.min(TOTAL_SEGMENTS, Math.max(1, Math.round(ratio * TOTAL_SEGMENTS))), over: false };
}

function Segment({ kind }: { kind: "white" | "gold" | "empty" | "red" }) {
  const bg =
    kind === "white" ? "#FFFFFF" :
    kind === "gold"  ? "var(--gold)" :
    kind === "red"   ? "var(--s3)" :
    "var(--meter-empty)";
  return <span className="h-4 inline-block" style={{ background: bg, transform: "skewX(-12deg)" }} />;
}

export function BudgetBar({
  state,
  onBudgetChange,
}: {
  state: GarageState;
  onBudgetChange: (n: number | null) => void;
}) {
  const [editing, setEditing] = useState<boolean>(false);
  const [draft, setDraft] = useState<string>(state.budget === null ? "" : String(state.budget));
  const inputRef = useRef<HTMLInputElement>(null);

  // Seed the draft from the current budget when editing starts (was a
  // sync effect; react-hooks/set-state-in-effect).
  const startEditing = () => {
    setDraft(state.budget === null ? "" : String(state.budget));
    setEditing(true);
  };

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const commit = () => {
    const trimmed = draft.trim().replace(/[,$]/g, "");
    if (trimmed === "") onBudgetChange(null);
    else {
      const n = Number(trimmed);
      if (Number.isFinite(n) && n >= 0) onBudgetChange(n);
    }
    setEditing(false);
  };

  const s = summarize(state);
  const seg = segmentState(s.overallTotal, s.budgetSet ? s.budget : null);

  const remaining = s.budgetSet ? s.budget - s.overallTotal : null;
  const verifiedTag =
    s.filledCount === 0 ? null :
    s.verifiedTotal > 0 && s.unverifiedTotal === 0 ? "verified" :
    s.verifiedTotal === 0 && s.unverifiedTotal > 0 ? "unverified" :
    "mixed";

  return (
    <section className="flex flex-wrap items-end gap-6">
      {/* ---------- Left: banner + headline + subtitle ---------- */}
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-3.5">
        <span
          className="self-start px-[18px] py-[6px] font-[family-name:var(--font-display)] text-[13px] font-bold tracking-[0.12em] text-[color:var(--ink)]"
          style={{ background: "var(--gold)", transform: "skewX(-12deg)" }}
        >
          <span className="inline-block" style={{ transform: "skewX(12deg)" }}>
            WEEK 01 · ENDS SUN 11:59 PM
          </span>
        </span>
        <h1 className="m-0 font-[family-name:var(--font-display)] text-[64px] font-bold italic uppercase leading-[0.92] text-[color:var(--ink)]">
          Weekend<br />Warriors
        </h1>
        <p className="flex flex-wrap gap-[18px] text-[15px] text-[color:var(--ink-soft)]">
          <span>Three cars</span>
          <span style={{ color: "var(--s3)" }}>/</span>
          <span>{s.budgetSet ? usd(s.budget) : "set a budget"}</span>
          <span style={{ color: "var(--s3)" }}>/</span>
          <span>One manual</span>
          <span style={{ color: "var(--s3)" }}>/</span>
          <span>One that seats four</span>
        </p>
      </div>

      {/* ---------- Right: budget panel ---------- */}
      <div
        className="flex min-w-0 flex-[1_1_340px] flex-col gap-3 px-[22px] py-5 text-white"
        style={{
          background: "var(--ink)",
          clipPath: "polygon(0 0, 100% 0, 100% calc(100% - 18px), calc(100% - 18px) 100%, 0 100%)",
        }}
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className="font-[family-name:var(--font-display)] text-[12px] tracking-[0.14em] text-[#B9C4D8]">
            BUDGET
          </span>
          <span className="font-[family-name:var(--font-display)] font-bold text-[28px] leading-none">
            {editing ? (
              <input
                ref={inputRef}
                className="w-32 bg-transparent text-right text-white placeholder:text-[#B9C4D8] focus:outline-none"
                type="text"
                inputMode="numeric"
                placeholder="not set"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commit}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") { setDraft(state.budget === null ? "" : String(state.budget)); setEditing(false); }
                }}
              />
            ) : s.budgetSet ? (
              <button
                type="button"
                onClick={startEditing}
                className="cursor-text"
                title="Click to edit budget"
              >
                {seg.over ? (
                  <>
                    <span style={{ color: "var(--s3)" }}>{usd(-((remaining ?? 0)))}</span>{" "}
                    <span className="text-[13px] font-normal text-[#B9C4D8]">OVER</span>
                  </>
                ) : (
                  <>
                    {usd(remaining ?? 0)}{" "}
                    <span className="text-[13px] font-normal text-[#B9C4D8]">LEFT</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={startEditing}
                className="font-normal text-[18px] text-[#B9C4D8] underline underline-offset-2"
              >
                set budget
              </button>
            )}
          </span>
        </div>

        <div className="grid grid-cols-12 gap-1" aria-label="budget meter">
          {Array.from({ length: TOTAL_SEGMENTS }, (_, i) => {
            const idx = i + 1;
            let kind: "white" | "gold" | "empty" | "red";
            if (seg.over) kind = "red";
            else if (idx > seg.filled) kind = "empty";
            else if (idx > seg.filled - GOLD_WARNING_TAIL) kind = "gold";
            else kind = "white";
            return <Segment key={idx} kind={kind} />;
          })}
        </div>

        <div className="flex items-baseline justify-between text-[13px] text-[#D5DCE8]">
          <span>
            {s.budgetSet
              ? `${usd(s.overallTotal)} of ${usd(s.budget)}${verifiedTag ? ` · ${verifiedTag}` : ""}`
              : `${usd(s.overallTotal)} across ${s.filledCount} car${s.filledCount === 1 ? "" : "s"}`}
          </span>
          <span>
            {s.unknownPriceCount > 0
              ? `+${s.unknownPriceCount} price pending`
              : null}
          </span>
        </div>
      </div>
    </section>
  );
}
