import { describe, expect, it } from "vitest";
import { pickNmax, type SnapshotCandidate } from "../calibrateNmax";

function row(o: Partial<SnapshotCandidate>): SnapshotCandidate {
  return {
    id: o.id ?? 0,
    active_count: o.active_count ?? 0,
    as_of: o.as_of ?? "2026-11-12",
    status: o.status ?? "ok",
    query_trim: o.query_trim ?? null,
    generation_id: o.generation_id ?? null,
    ...o,
  };
}

describe("pickNmax", () => {
  it("excludes all-years control rows (generation_id null) even when they top active_count", () => {
    const rows = [
      row({ id: 1, generation_id: null, active_count: 83605, query_make: "Toyota", query_model: "Camry" }),
      row({ id: 16, generation_id: null, active_count: 56342, query_make: "HONDA",  query_model: "Civic" }),
      row({ id: 7,  generation_id: 6,    active_count: 32119, query_make: "FORD",   query_model: "F-150", year_min: 2015, year_max: 2020 }),
      row({ id: 2,  generation_id: 1,    active_count: 18242, query_make: "BMW",    query_model: "3 Series" }),
    ];
    const r = pickNmax(rows);
    expect(r.N_max).toBe(32119);
    expect(r.snapshot_id).toBe(7);
    expect(r.generation_id).toBe(6);
    expect(r.N_max_source).toContain("id=7");
    expect(r.N_max_source).toContain("generation_id=6");
    expect(r.N_max_source).toContain("as_of=2026-11-12");
  });

  it("excludes trim rows (query_trim non-null) even with generation_id set", () => {
    const rows = [
      row({ id: 10, generation_id: 1, query_trim: "M340i", active_count: 99999 }),
      row({ id: 11, generation_id: 1, query_trim: null,    active_count: 100 }),
    ];
    expect(pickNmax(rows).snapshot_id).toBe(11);
  });

  it("excludes suspect_zero and error rows", () => {
    const rows = [
      row({ id: 1, generation_id: 6, status: "suspect_zero", active_count: 0 }),
      row({ id: 2, generation_id: 7, status: "error",        active_count: 0 }),
      row({ id: 3, generation_id: 8, status: "ok",           active_count: 500 }),
    ];
    expect(pickNmax(rows).snapshot_id).toBe(3);
  });

  it("empty / all-filtered -> throws with a legible message", () => {
    expect(() => pickNmax([])).toThrow(/calibrate_n_max/);
    expect(() => pickNmax([row({ generation_id: null, active_count: 1000 })])).toThrow(/calibrate_n_max/);
  });
});
