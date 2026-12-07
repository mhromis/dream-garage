// History: saved garages grouped by challenge, newest group first,
// newest submission within a group first. Names only (no thumbnails)
// so browsing doesn't touch the image budget. Save times render in
// the browser's local time via the LocalTime client component.

import "server-only";
import Link from "next/link";
import { supabaseHistoryStore } from "@/lib/history/supabase";
import { buildHistoryGroups } from "@/lib/history/listView";
import { NavTabs } from "@/components/nav/NavTabs";
import { LocalTime } from "@/components/util/LocalTime";
import { Wordmark } from "@/components/design/Wordmark";
import { LiveryBand } from "@/components/design/LiveryBand";
// This page reads live Supabase rows each visit (newest saves first).
export const instant = false;

export default async function HistoryPage() {
  const challenges = await supabaseHistoryStore.listChallengesWithSubmissionCounts();
  const submissionsByChallenge = new Map();
  const latestScoreBySubmission = new Map();
  await Promise.all(challenges.map(async (c) => {
    const subs = await supabaseHistoryStore.listSubmissionsByChallenge(c.id);
    submissionsByChallenge.set(c.id, subs);
    await Promise.all(subs.map(async (s) => {
      const sc = await supabaseHistoryStore.getLatestScoreForSubmission(s.id);
      latestScoreBySubmission.set(s.id, sc);
    }));
  }));
  const groups = buildHistoryGroups(challenges, submissionsByChallenge, latestScoreBySubmission);

  return (
    <>
      <LiveryBand />
      <main className="mx-auto w-full max-w-[1280px] space-y-6 px-6 py-6 md:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Wordmark />
          <NavTabs current="history" />
        </div>

        {groups.length === 0 ? (
          <p className="text-sm text-[color:var(--ink-muted)]">No saved garages yet.</p>
        ) : groups.map((g) => (
          <section key={g.challenge.id} className="rounded border border-[color:var(--ink)]">
            <header className="flex items-baseline justify-between gap-2 border-b border-[color:var(--ink)] bg-[color:var(--paper)] px-3 py-2">
              <div className="font-[family-name:var(--font-display)] text-[16px] font-bold uppercase tracking-[0.06em]">
                {g.challenge.prompt_id}
              </div>
              <div className="text-[11px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
                opens_at {g.challenge.opens_at} · {g.rows.length} save{g.rows.length === 1 ? "" : "s"}
              </div>
            </header>
            <ul>
              {g.rows.map((r) => (
                <li key={r.submissionId} className="border-t border-[color:var(--ink)]/15 first:border-t-0">
                  <Link
                    href={`/garages/${r.submissionId}`}
                    className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 px-3 py-2 hover:bg-[color:var(--paper)]"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold">{r.label}</div>
                      <div className="truncate text-[11px] text-[color:var(--ink-muted)]">
                        {r.carNames.filter(Boolean).join(" · ") || "(empty)"}
                      </div>
                    </div>
                    <div className="text-[11px] text-[color:var(--ink-muted)]">
                      <LocalTime iso={r.createdAtIso} />
                    </div>
                    <div className="font-[family-name:var(--font-display)] text-[14px] font-bold tabular-nums">
                      {r.total != null ? r.total.toFixed(1) : "—"}
                    </div>
                    <div className="text-[11px] text-[color:var(--ink-muted)]">
                      {r.reason ?? ""}
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
