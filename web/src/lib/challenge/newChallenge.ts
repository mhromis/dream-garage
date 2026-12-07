// Challenge lives on the garage JSON (D34): { prompt_id,
// scoring_version, opens_at }. There is no challenges table. This
// helper stamps opens_at = today's UTC date on a fresh challenge and
// carries the shipped config's scoring_version.

export interface Challenge {
  // Minted client-side by newChallenge() so a fresh challenge always
  // has an id. On disk, older (commit-6) challenges may have no id;
  // the Save path back-fills them. Readers tolerate undefined.
  id?: string;
  prompt_id: string;
  scoring_version: string;
  opens_at: string;      // "YYYY-MM-DD" (UTC)
}

export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function mintId(): string {
  // crypto.randomUUID is in both the browser and Node (18+); both
  // return RFC4122 v4 strings. Throw if neither is available so a
  // non-unique clock-based id can't silently corrupt history.
  const g = (globalThis as unknown as { crypto?: { randomUUID?: () => string } }).crypto;
  if (g && typeof g.randomUUID === "function") return g.randomUUID();
  throw new Error("crypto.randomUUID unavailable; cannot mint challenge id");
}

export function newChallenge(
  promptId: string, scoringVersion: string, now: Date = new Date(),
): Challenge {
  return {
    id: mintId(),
    prompt_id: promptId,
    scoring_version: scoringVersion,
    opens_at: utcToday(now),
  };
}
