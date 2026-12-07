// Snapshot picker (D53): latest ok snapshot dated on or before
// opened_at; else earliest ok snapshot dated after. Returns null if no
// usable snapshot exists. "Usable" here = status 'ok'; 'suspect_zero'
// is treated as missing by the scoring layer upstream.

export interface SnapshotLike {
  id: number;
  status: "ok" | "suspect_zero" | "error";
  as_of: string;        // "YYYY-MM-DD"
}

function iso(a: string, b: string): number { return a.localeCompare(b); }

export function pickSnapshot<T extends SnapshotLike>(
  snapshots: readonly T[], openedAt: string,
): T | null {
  const ok = snapshots.filter((s) => s.status === "ok");
  if (ok.length === 0) return null;
  const onOrBefore = ok.filter((s) => iso(s.as_of, openedAt) <= 0);
  if (onOrBefore.length > 0) {
    return onOrBefore.slice().sort((a, b) => iso(b.as_of, a.as_of))[0];
  }
  return ok.slice().sort((a, b) => iso(a.as_of, b.as_of))[0];
}
