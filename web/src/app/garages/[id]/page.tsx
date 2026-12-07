// /garages/<id>: read-only saved garage page. Rendered from saved
// data only -- no live catalog read, no re-score, no commonness
// re-fetch (D56). Card images route through the existing
// carimage.dev budget: a repeat (vehicle, color, angle) within the
// same UTC month is free; a later month counts again and falls back
// to silhouettes if the soft cap is hit.

import "server-only";
import { notFound } from "next/navigation";
import { supabaseHistoryStore } from "@/lib/history/supabase";
import { snapshotToCardView } from "@/lib/history/toCardView";
import { NavTabs } from "@/components/nav/NavTabs";
import { LocalTime } from "@/components/util/LocalTime";
import { Wordmark } from "@/components/design/Wordmark";
import { LiveryBand } from "@/components/design/LiveryBand";
import { SavedCard } from "@/components/garage/SavedCard";
import { SavedGarageActions } from "@/components/garage/SavedGarageActions";
import { reasonLabel } from "@/lib/scoring/reasons";
// This page's data changes per visit (Supabase reads a dynamic id);
// opting out of prerender so Next doesn't try to cache it.
export const instant = false;

type PageProps = { params: Promise<{ id: string }> };

export default async function SavedGaragePage({ params }: PageProps) {
  const { id } = await params;
  const submission = await supabaseHistoryStore.getSubmission(id);
  if (!submission) notFound();
  const score = await supabaseHistoryStore.getLatestScoreForSubmission(submission.id);
  const carScores = score
    ? await supabaseHistoryStore.listCarScoresForScore(score.id)
    : [];
  const carScoreBySlot = new Map<number, typeof carScores[number]>();
  for (const cs of carScores) carScoreBySlot.set(cs.slot, cs);

  const budget = (score?.budget as { used?: number; ceiling?: number; unverified_amount?: number } | undefined) ?? {};

  return (
    <>
      <LiveryBand />
      <main className="mx-auto w-full max-w-[1280px] space-y-6 px-6 py-6 md:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Wordmark />
          <NavTabs current="history" />
        </div>

        <section className="rounded border border-[color:var(--ink)] bg-white p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="min-w-0">
              <div className="font-[family-name:var(--font-display)] text-[18px] font-bold uppercase tracking-[0.06em]">
                {submission.label}
              </div>
              {submission.note && (
                <div className="mt-0.5 text-[12px] text-[color:var(--ink-muted)]">{submission.note}</div>
              )}
              <div className="mt-1 text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
                saved <LocalTime iso={submission.created_at} />
                {score && <> · scoring {score.scoring_version}</>}
              </div>
            </div>
            <SavedGarageActions submissionId={submission.id} />
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-3">
            <Stat label="Garage total" value={score?.scorable ? score.garage_total!.toFixed(1) : "—"}
                  note={score?.scorable ? undefined : (score ? reasonLabel(score.reason) : "not scored")} />
            <Stat label="Budget" value={budget.ceiling != null
              ? `$${Math.round(budget.used ?? 0).toLocaleString()} of $${Math.round(budget.ceiling).toLocaleString()}`
              : "—"} note={budget.unverified_amount
                ? `unverified $${Math.round(budget.unverified_amount).toLocaleString()} (D30)`
                : undefined} />
            <Stat label="Synergy" value={
              score && (score.synergy as { result?: { ok?: boolean } } | null)?.result?.ok
                ? "ok" : "—"
            } />
          </div>
        </section>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          {submission.cars.map((snap, i) =>
            snap ? (
              <SavedCard key={i} bayIndex={i}
                view={snapshotToCardView(snap, carScoreBySlot.get(i) ?? null)} />
            ) : (
              <div key={i} className="rounded border border-dashed border-[color:var(--ink)]/30 p-6 text-center text-xs text-[color:var(--ink-muted)]">
                empty slot
              </div>
            ),
          )}
        </div>
      </main>
    </>
  );
}

function Stat({ label, value, note }: { label: string; value: string; note?: string | null }) {
  return (
    <div className="rounded border border-[color:var(--ink)]/20 bg-[color:var(--paper)] p-2">
      <div className="text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">{label}</div>
      <div className="font-[family-name:var(--font-display)] text-[16px] font-semibold">{value}</div>
      {note && <div className="mt-0.5 text-[10px] text-[color:var(--ink-muted)]">{note}</div>}
    </div>
  );
}
