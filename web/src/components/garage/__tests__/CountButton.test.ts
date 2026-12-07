import { describe, expect, it } from "vitest";
import { mapCountResponseToPatch } from "../CountButton";

describe("mapCountResponseToPatch", () => {
  it("ok row -> full patch with snapshotId and matchedBy=generation_id", () => {
    const patch = mapCountResponseToPatch({
      id: 101, active_count: 92, as_of: "2026-11-16",
      status: "ok", source: "marketcheck", generation_id: 58,
    });
    expect(patch).toEqual({
      snapshotId: 101,
      activeCount: 92,
      asOf: "2026-11-16",
      status: "ok",
      source: "marketcheck",
      matchedBy: "generation_id",
    });
  });

  it("suspect_zero row still returns a patch; caller decides how to render", () => {
    const patch = mapCountResponseToPatch({
      id: 42, active_count: 0, as_of: "2026-11-16",
      status: "suspect_zero", source: "marketcheck", generation_id: 7,
    });
    expect(patch).not.toBeNull();
    expect(patch!.status).toBe("suspect_zero");
    expect(patch!.activeCount).toBe(0);
    expect(patch!.snapshotId).toBe(42);
  });

  it("legacy row with no generation_id -> matchedBy=query_fields", () => {
    const patch = mapCountResponseToPatch({
      id: 7, active_count: 500, as_of: "2026-10-01",
      status: "ok", source: "marketcheck", generation_id: null,
    });
    expect(patch!.matchedBy).toBe("query_fields");
  });

  it("error status -> null (no usable patch)", () => {
    const patch = mapCountResponseToPatch({
      id: 1, active_count: 0, as_of: "2026-11-16",
      status: "error", source: "marketcheck", generation_id: 1,
    });
    expect(patch).toBeNull();
  });
});
