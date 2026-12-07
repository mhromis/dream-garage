import { describe, expect, it } from "vitest";
import { lookupCommonness, effectiveYearMax, isUsable, formatCommonness, type CommonnessView } from "../commonness";
import type {
  CatalogStore, CommonnessSnapshotRow, NewCommonnessSnapshotRow,
} from "../store";

// In-memory CatalogStore stub; only the commonness methods are used
// here. Everything else throws.
function store(seed: CommonnessSnapshotRow[]): CatalogStore {
  const rows: CommonnessSnapshotRow[] = [...seed];
  return {
    async getVinPattern() { throw new Error("unused"); },
    async getVariants() { throw new Error("unused"); },
    async getGeneration() { throw new Error("unused"); },
    async listGenerationsByMake() { throw new Error("unused"); },
    async listVariantsByGeneration() { throw new Error("unused"); },
    async insertGenerationIgnore() { throw new Error("unused"); },
    async insertVariantIgnore() { throw new Error("unused"); },
    async insertVinPatternIgnore() { throw new Error("unused"); },
    async findLatestCommonnessByGeneration(gid) {
      return rows
        .filter((r) => r.generation_id === gid && r.query_trim === null
          && (r.status === "ok" || r.status === "suspect_zero"))
        .sort((a, b) => b.as_of.localeCompare(a.as_of))[0] ?? null;
    },
    async findLatestCommonnessByQuery(make, model, ymin, ymax) {
      return rows
        .filter((r) =>
          r.generation_id == null &&
          r.query_make === make &&
          r.query_model === model &&
          r.query_trim === null &&
          (r.status === "ok" || r.status === "suspect_zero") &&
          (r.year_min ?? null) === (ymin ?? null) &&
          (r.year_max ?? null) === (ymax ?? null),
        )
        .sort((a, b) => b.as_of.localeCompare(a.as_of))[0] ?? null;
    },
    async findCommonnessByQueryAndDate(make, model, ymin, ymax, asOf) {
      return rows.find((r) =>
        r.query_make === make &&
        r.query_model === model &&
        r.query_trim === null &&
        (r.year_min ?? null) === (ymin ?? null) &&
        (r.year_max ?? null) === (ymax ?? null) &&
        r.as_of === asOf,
      ) ?? null;
    },
    async listCommonnessSnapshotsByGeneration(gid) {
      return rows.filter((r) => r.generation_id === gid && r.query_trim === null
        && (r.status === "ok" || r.status === "suspect_zero"));
    },
    async insertCommonnessIgnore(row: NewCommonnessSnapshotRow) {
      const existing = rows.find((r) =>
        r.query_make === row.query_make &&
        r.query_model === row.query_model &&
        (r.query_trim ?? null) === (row.query_trim ?? null) &&
        (r.year_min ?? null) === (row.year_min ?? null) &&
        (r.year_max ?? null) === (row.year_max ?? null) &&
        r.as_of === row.as_of,
      );
      if (existing) return existing;
      const stored = { id: rows.length + 1, ...row };
      rows.push(stored);
      return stored;
    },
  };
}

const snap = (o: Partial<CommonnessSnapshotRow>): CommonnessSnapshotRow => ({
  id: o.id ?? 0,
  query_make: o.query_make ?? "BMW",
  query_model: o.query_model ?? "3 Series",
  query_trim: o.query_trim ?? null,
  year_min: o.year_min ?? null,
  year_max: o.year_max ?? null,
  generation_id: o.generation_id ?? null,
  variant_id: o.variant_id ?? null,
  active_count: o.active_count ?? null,
  status: o.status ?? "ok",
  source: o.source ?? "marketcheck",
  as_of: o.as_of ?? "2026-11-01",
});

describe("lookupCommonness", () => {
  it("prefers generation_id match and returns the latest ok snapshot", async () => {
    const s = store([
      snap({ id: 1, generation_id: 100, active_count: 500, as_of: "2025-09-01" }),
      snap({ id: 2, generation_id: 100, active_count: 650, as_of: "2026-06-15" }),
      snap({ id: 3, generation_id: 100, active_count: 700, as_of: "2026-10-01" }),
    ]);
    const r = await lookupCommonness(s, {
      generationId: 100,
      queryMake: "BMW", queryModel: "3 Series",
      yearMin: 2019, yearMax: 2026,
    });
    expect(r).not.toBeNull();
    expect(r!.snapshotId).toBe(3);
    expect(r!.activeCount).toBe(700);
    expect(r!.matchedBy).toBe("generation_id");
  });

  it("falls back to exact query-field match for legacy rows with no generation_id", async () => {
    const s = store([
      snap({ id: 7, generation_id: null,
             query_make: "BMW", query_model: "3 Series",
             year_min: 2019, year_max: 2026,
             active_count: 420, as_of: "2026-02-01" }),
    ]);
    const r = await lookupCommonness(s, {
      generationId: 100,
      queryMake: "BMW", queryModel: "3 Series",
      yearMin: 2019, yearMax: 2026,
    });
    expect(r).not.toBeNull();
    expect(r!.snapshotId).toBe(7);
    expect(r!.matchedBy).toBe("query_fields");
  });

  it("returns null when no ok snapshot exists", async () => {
    const s = store([]);
    const r = await lookupCommonness(s, {
      generationId: 100,
      queryMake: "BMW", queryModel: "3 Series",
      yearMin: 2019, yearMax: 2026,
    });
    expect(r).toBeNull();
  });

  it("ignores snapshots with non-null query_trim (D53: generation grain)", async () => {
    const s = store([
      snap({ id: 1, generation_id: 100, query_trim: "M340i",
             active_count: 90, as_of: "2026-11-01" }),
    ]);
    const r = await lookupCommonness(s, {
      generationId: 100,
      queryMake: "BMW", queryModel: "3 Series",
      yearMin: 2019, yearMax: 2026,
    });
    expect(r).toBeNull();
  });

  it("returns suspect_zero snapshots so the UI can show 'no usable count'", async () => {
    const s = store([
      snap({ id: 1, generation_id: 100, status: "suspect_zero", active_count: 0, as_of: "2026-11-02" }),
    ]);
    const r = await lookupCommonness(s, {
      generationId: 100,
      queryMake: "BMW", queryModel: "3 Series",
      yearMin: 2019, yearMax: 2026,
    });
    expect(r).not.toBeNull();
    expect(r!.status).toBe("suspect_zero");
    expect(isUsable(r)).toBe(false);
  });

  it("skips error-status rows (active_count is null)", async () => {
    const s = store([
      snap({ id: 1, generation_id: 100, status: "error", active_count: null, as_of: "2026-11-02" }),
    ]);
    const r = await lookupCommonness(s, {
      generationId: 100,
      queryMake: "BMW", queryModel: "3 Series",
      yearMin: 2019, yearMax: 2026,
    });
    expect(r).toBeNull();
  });

  it("G20 case: finds the 2019-2026 generation_id snapshot (year_end null style)", async () => {
    const s = store([
      snap({ id: 42, generation_id: 1, query_make: "BMW", query_model: "3 Series",
             year_min: 2019, year_max: 2026, active_count: 1234, as_of: "2026-10-30" }),
    ]);
    const r = await lookupCommonness(s, {
      generationId: 1,
      queryMake: "BMW", queryModel: "3 Series",
      yearMin: 2019, yearMax: 2026,
    });
    expect(r).not.toBeNull();
    expect(r!.snapshotId).toBe(42);
    expect(r!.activeCount).toBe(1234);
  });
});

describe("effectiveYearMax", () => {
  it("returns year_end when present", () => {
    expect(effectiveYearMax(2014)).toBe(2014);
  });
  it("returns current UTC year + 1 when year_end is null (still-in-production)", () => {
    const now = new Date("2026-05-15T00:00:00Z");
    expect(effectiveYearMax(null, now)).toBe(2027);
  });
});

describe("isUsable / formatCommonness", () => {
  const ok: CommonnessView = {
    snapshotId: 1, activeCount: 743, asOf: "2026-11-16",
    source: "marketcheck", status: "ok", matchedBy: "generation_id",
  };
  const suspect: CommonnessView = { ...ok, snapshotId: 2, activeCount: 0, status: "suspect_zero" };

  it("isUsable: ok is usable, suspect_zero is not, null is not", () => {
    expect(isUsable(ok)).toBe(true);
    expect(isUsable(suspect)).toBe(false);
    expect(isUsable(null)).toBe(false);
    expect(isUsable(undefined)).toBe(false);
  });

  it("formatCommonness: ok -> 'N active (as of ...)'", () => {
    expect(formatCommonness(ok)).toBe("743 active (as of 2026-11-16)");
  });
  it("formatCommonness: formats numbers with thousands separators", () => {
    expect(formatCommonness({ ...ok, activeCount: 32119 })).toBe("32,119 active (as of 2026-11-16)");
  });
  it("formatCommonness: suspect_zero -> 'No listings found (query may be wrong)'", () => {
    expect(formatCommonness(suspect)).toBe("No listings found (query may be wrong)");
  });
  it("formatCommonness: null -> null", () => {
    expect(formatCommonness(null)).toBeNull();
  });
});

describe("findCommonnessByQueryAndDate (24h cache gate)", () => {
  it("returns a same-day row regardless of status, so the route can skip Marketcheck", async () => {
    const s = store([
      snap({ id: 55, generation_id: 58, query_make: "PONTIAC", query_model: "G8",
             year_min: 2008, year_max: 2009, active_count: 92, status: "ok", as_of: "2026-11-16" }),
    ]);
    const r = await s.findCommonnessByQueryAndDate("PONTIAC", "G8", 2008, 2009, "2026-11-16");
    expect(r).not.toBeNull();
    expect(r!.id).toBe(55);
  });

  it("returns null for a different date", async () => {
    const s = store([
      snap({ id: 55, query_make: "PONTIAC", query_model: "G8", year_min: 2008, year_max: 2009, as_of: "2026-11-15" }),
    ]);
    const r = await s.findCommonnessByQueryAndDate("PONTIAC", "G8", 2008, 2009, "2026-11-16");
    expect(r).toBeNull();
  });

  it("also returns suspect_zero same-day rows (prevents retry against budget)", async () => {
    const s = store([
      snap({ id: 99, query_make: "PONTIAC", query_model: "G8", year_min: 2008, year_max: 2009,
             status: "suspect_zero", active_count: 0, as_of: "2026-11-16" }),
    ]);
    const r = await s.findCommonnessByQueryAndDate("PONTIAC", "G8", 2008, 2009, "2026-11-16");
    expect(r).not.toBeNull();
    expect(r!.status).toBe("suspect_zero");
  });
});
