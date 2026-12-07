import { describe, expect, it } from "vitest";
import { pickSnapshot, type SnapshotLike } from "../snapshot";

const mk = (id: number, as_of: string, status: SnapshotLike["status"] = "ok"): SnapshotLike =>
  ({ id, as_of, status });

describe("pickSnapshot (D53)", () => {
  it("picks the latest ok snapshot on or before opens_at", () => {
    const rows = [
      mk(1, "2026-11-10"),
      mk(2, "2026-11-12"),
      mk(3, "2026-11-16"),
      mk(4, "2026-11-20"),
    ];
    const r = pickSnapshot(rows, "2026-11-16");
    expect(r?.id).toBe(3);
  });
  it("picks same-day when opens_at matches an as_of", () => {
    const rows = [mk(1, "2026-11-15"), mk(2, "2026-11-16")];
    expect(pickSnapshot(rows, "2026-11-16")?.id).toBe(2);
  });
  it("no on-or-before -> earliest after (D53 fallback)", () => {
    const rows = [mk(1, "2026-11-20"), mk(2, "2026-11-25")];
    expect(pickSnapshot(rows, "2026-11-16")?.id).toBe(1);
  });
  it("only non-ok rows -> null (caller treats as missing)", () => {
    const rows = [mk(1, "2026-11-16", "suspect_zero"), mk(2, "2026-11-17", "error")];
    expect(pickSnapshot(rows, "2026-11-16")).toBeNull();
  });
  it("empty -> null", () => {
    expect(pickSnapshot([], "2026-11-16")).toBeNull();
  });
});
