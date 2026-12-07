// GarageHeader: prompt header + New challenge action + scoring summary.
// Before a challenge is stamped the header is minimal; after it, the
// scoring lines (synergy, budget, garage total) appear.

"use client";

import { newChallenge, type Challenge } from "@/lib/challenge/newChallenge";
import type { SlotScoredBreakdown } from "@/lib/garage/scoreGarage";
import { reasonLabel } from "@/lib/scoring/reasons";
import { SLEEPER_AGENTS } from "@/lib/prompts/sleeperAgents";
import { SaveForm } from "./SaveForm";

// Everything about the active prompt (id, title, blurb, scoring
// version, budget) comes from the shipped config via a shared module,
// so a constant in this file can't drift away from data/prompts/.
const PROMPT_ID = SLEEPER_AGENTS.prompt_id;
const PROMPT_TITLE = SLEEPER_AGENTS.title;
const PROMPT_BLURB = SLEEPER_AGENTS.blurb;
const SCORING_VERSION = SLEEPER_AGENTS.scoring_version;
const BUDGET = SLEEPER_AGENTS.budget;

function fmtUsd(n: number): string {
  return `$${Math.round(n).toLocaleString()}`;
}

// Meter text. Under (or at) the limit: "$62,701 of $65,000 · $2,299
// left", normal color. Over: "$70,000 of $65,000 · over by $5,000",
// red (budgetOver). The overage is always a positive amount.
export function budgetLine(spent: number, limit: number, over: boolean): string {
  const head = `${fmtUsd(spent)} of ${fmtUsd(limit)}`;
  if (over || spent > limit) return `${head} · over by ${fmtUsd(Math.abs(spent - limit))}`;
  return `${head} · ${fmtUsd(limit - spent)} left`;
}

export interface GarageHeaderView {
  challenge: Challenge | null;
  breakdown: SlotScoredBreakdown | null;
  anyUnverifiedPrice: boolean;
  scoringError?: string | null;
}

export function garageHeaderLines(v: GarageHeaderView): {
  synergy: string;
  budget: string;
  budgetOver: boolean;
  totalLabel: string;
  totalReason?: string;
  verifiedNote: string | null;
} {
  const { challenge, breakdown, scoringError } = v;
  if (!challenge) {
    return {
      synergy: "no challenge yet",
      budget: `budget ${fmtUsd(BUDGET)}`,
      budgetOver: false,
      totalLabel: "—",
      verifiedNote: null,
    };
  }
  if (!breakdown) {
    return {
      synergy: scoringError ? `scoring failed: ${scoringError}` : "not scored yet",
      budget: `budget ${fmtUsd(BUDGET)}`,
      budgetOver: false,
      totalLabel: "—",
      verifiedNote: null,
    };
  }
  // The limit the score was computed against (same prompt file as
  // BUDGET; the server re-scores a breakdown saved under another limit).
  const limit = breakdown.budget.limit;
  const spent = breakdown.budget.spent;
  const over = breakdown.budget.over;
  const synergy = (() => {
    const r = breakdown.synergy.result;
    if (!r) return "—";
    if (r.ok) return "three different generations · ok";
    if (r.violated.startsWith("same_generation")) return `two cars share a generation (${r.violated.split(":")[1]})`;
    if (r.violated === "slots_not_filled") return "needs three cars";
    if (r.violated === "generation_id_missing") return "a car has no catalog match yet";
    return r.violated;
  })();
  const eligibleCount = breakdown.cars.filter((c) => c != null && c.eligible).length;
  const totalLabel = breakdown.valid ? breakdown.garage_total.toFixed(1)
                    : eligibleCount < 3 ? "—"
                    : "—";
  const totalReason = breakdown.valid ? undefined
                     : eligibleCount < 3 ? `${eligibleCount} of 3 cars eligible; eligible cars still scored below`
                     : reasonLabel(breakdown.invalid_reason);
  const verifiedNote = v.anyUnverifiedPrice ? "price unverified (D30)" : null;
  return {
    synergy,
    budget: budgetLine(spent, limit, over),
    budgetOver: over,
    totalLabel,
    totalReason,
    verifiedNote,
  };
}

export function GarageHeader({
  challenge, breakdown, anyUnverifiedPrice, filledSlots, onStartChallenge, scoringError,
}: {
  challenge: Challenge | null;
  breakdown: SlotScoredBreakdown | null;
  anyUnverifiedPrice: boolean;
  filledSlots: number;
  onStartChallenge: (c: Challenge) => void;
  scoringError?: string | null;
}) {
  const lines = garageHeaderLines({ challenge, breakdown, anyUnverifiedPrice, scoringError });
  return (
    <section className="rounded border border-[color:var(--ink)] bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="min-w-0">
          <div className="font-[family-name:var(--font-display)] text-[18px] font-bold uppercase tracking-[0.06em]">
            {PROMPT_TITLE}
          </div>
          <div className="mt-0.5 text-[12px] text-[color:var(--ink-muted)]">{PROMPT_BLURB}</div>
          {challenge && (
            <div className="mt-1 text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
              scoring {SCORING_VERSION} · opens_at {challenge.opens_at}
            </div>
          )}
        </div>
        <div className="flex items-start gap-2">
          <button
            type="button"
            onClick={() => onStartChallenge(newChallenge(PROMPT_ID, SCORING_VERSION))}
            className="px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold tracking-[0.1em] text-white"
            style={{ background: "var(--ink)", transform: "skewX(-12deg)" }}
          >
            <span className="inline-block" style={{ transform: "skewX(12deg)" }}>
              {challenge ? "NEW CHALLENGE" : "START CHALLENGE"}
            </span>
          </button>
          <SaveForm challengeId={challenge?.id ?? null} filledSlots={filledSlots} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
        <StatLine label="Synergy" value={lines.synergy} />
        <StatLine label="Budget" value={lines.budget} tone={lines.budgetOver ? "bad" : "ok"} note={lines.verifiedNote} />
        <StatLine label="Garage total" value={lines.totalLabel} note={lines.totalReason ?? undefined} />
      </div>
    </section>
  );
}

function StatLine({ label, value, note, tone }: { label: string; value: string; note?: string | null; tone?: "ok" | "bad" }) {
  return (
    <div className="rounded border border-[color:var(--ink)]/20 bg-[color:var(--paper)] p-2">
      <div className="text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">{label}</div>
      <div className={`font-[family-name:var(--font-display)] text-[16px] font-semibold ${tone === "bad" ? "text-red-700" : ""}`}>
        {value}
      </div>
      {note && <div className="mt-0.5 text-[10px] text-[color:var(--ink-muted)]">{note}</div>}
    </div>
  );
}
