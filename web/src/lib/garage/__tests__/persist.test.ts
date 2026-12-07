// validateGarageState only (pure). The disk read/write paths are
// exercised end-to-end by the dev server during Max's verification
// step; a round-trip unit test is not worth the fs mock for the
// skeleton commit.

import { describe, expect, it } from "vitest";
import { validateGarageState } from "../persist";

describe("validateGarageState", () => {
  it("accepts an empty garage", () => {
    const r = validateGarageState({ budget: null, slots: [null, null, null] });
    expect(r.ok).toBe(true);
  });

  it("accepts a filled garage", () => {
    const r = validateGarageState({
      budget: 50000,
      slots: [
        { kind: "filled", originalInput: "x", car: { vin: "A".repeat(17) } },
        null, null,
      ],
    });
    expect(r.ok).toBe(true);
  });

  it("rejects wrong slot count", () => {
    const r = validateGarageState({ budget: null, slots: [null, null] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("slots_shape");
  });

  it("rejects non-number budget (other than null)", () => {
    const r = validateGarageState({ budget: "fifty", slots: [null, null, null] });
    expect(r.ok).toBe(false);
  });

  it("rejects negative budget", () => {
    const r = validateGarageState({ budget: -1, slots: [null, null, null] });
    expect(r.ok).toBe(false);
  });

  it("rejects a slot missing a VIN", () => {
    const r = validateGarageState({
      budget: null,
      slots: [{ kind: "filled", originalInput: "x", car: {} }, null, null],
    });
    expect(r.ok).toBe(false);
  });
});
