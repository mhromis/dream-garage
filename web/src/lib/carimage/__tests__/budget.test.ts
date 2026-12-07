// carimage budget: distinct combos per UTC month, soft cap 90. A
// combo already used this month is always allowed (free re-fetch
// upstream).

import { describe, expect, it } from "vitest";
import {
  comboKey, emptyBudget, recordHeaders, reserveInState, rollover, SOFT_CAP,
} from "../budget";

const NOV = new Date("2026-11-05T00:00:00Z");
const DEC = new Date("2026-12-01T00:00:00Z");

describe("carimage budget", () => {
  it("empty state is for the current UTC month", () => {
    const s = emptyBudget(NOV);
    expect(s.month).toBe("2026-11");
    expect(s.combos).toEqual([]);
  });

  it("rolls over on month boundary", () => {
    const s = { month: "2026-11", combos: ["a|b|c"], lastUsed: 5, lastIncluded: 100 };
    const next = rollover(s, DEC);
    expect(next.month).toBe("2026-12");
    expect(next.combos).toEqual([]);
    expect(next.lastUsed).toBe(null);
  });

  it("reserves a new combo and persists it", () => {
    const s = emptyBudget(NOV);
    const r = reserveInState(s, comboKey("v1", "white", "front-3-4-right"), NOV);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.alreadyUsed).toBe(false);
      expect(r.state.combos).toContain("v1|white|front-3-4-right");
    }
  });

  it("a combo already in use is always allowed without growing the set", () => {
    let s = emptyBudget(NOV);
    const key = comboKey("v1", "white", "front-3-4-right");
    const first = reserveInState(s, key, NOV);
    expect(first.ok).toBe(true); if (!first.ok) throw new Error();
    s = first.state;
    // Now fill to the cap with other combos.
    while (s.combos.length < SOFT_CAP) {
      const n = s.combos.length;
      const fillKey = comboKey(`v${n + 2}`, "white", "front-3-4-right");
      const r = reserveInState(s, fillKey, NOV);
      expect(r.ok).toBe(true); if (!r.ok) throw new Error();
      s = r.state;
    }
    // At cap, a NEW combo is denied.
    const denied = reserveInState(s, comboKey("vNEW", "white", "front-3-4-right"), NOV);
    expect(denied.ok).toBe(false);
    // But the already-used one still goes through.
    const reuse = reserveInState(s, key, NOV);
    expect(reuse.ok).toBe(true);
    if (reuse.ok) {
      expect(reuse.alreadyUsed).toBe(true);
      expect(reuse.state.combos.length).toBe(SOFT_CAP);
    }
  });

  it("records upstream header values without blowing away prior ones", () => {
    const s = emptyBudget(NOV);
    const a = recordHeaders(s, 5, 100);
    expect(a.lastUsed).toBe(5); expect(a.lastIncluded).toBe(100);
    const b = recordHeaders(a, null, null);        // null keeps prior
    expect(b.lastUsed).toBe(5); expect(b.lastIncluded).toBe(100);
    const c = recordHeaders(b, 7, null);
    expect(c.lastUsed).toBe(7); expect(c.lastIncluded).toBe(100);
  });
});
