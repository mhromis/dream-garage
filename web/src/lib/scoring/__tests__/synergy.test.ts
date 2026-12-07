import { describe, expect, it } from "vitest";
import { threeDifferentGenerations } from "../synergy";

describe("threeDifferentGenerations", () => {
  it("three distinct non-null generation_ids -> ok", () => {
    expect(threeDifferentGenerations([{ generation_id: 1 }, { generation_id: 2 }, { generation_id: 3 }]))
      .toEqual({ ok: true });
  });
  it("two share -> violated same_generation:<id>", () => {
    const r = threeDifferentGenerations([{ generation_id: 1 }, { generation_id: 2 }, { generation_id: 1 }]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.violated).toBe("same_generation:1");
  });
  it("all three share -> violated same_generation:<id>", () => {
    const r = threeDifferentGenerations([{ generation_id: 5 }, { generation_id: 5 }, { generation_id: 5 }]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.violated).toBe("same_generation:5");
  });
  it("fewer than 3 slots -> slots_not_filled", () => {
    const r = threeDifferentGenerations([{ generation_id: 1 }, { generation_id: 2 }]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.violated).toBe("slots_not_filled");
  });
  it("null generation_id -> generation_id_missing", () => {
    const r = threeDifferentGenerations([{ generation_id: 1 }, { generation_id: null }, { generation_id: 2 }]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.violated).toBe("generation_id_missing");
  });
});
