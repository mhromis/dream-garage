import { describe, expect, it } from "vitest";
import { newChallenge, utcToday } from "../newChallenge";

describe("utcToday", () => {
  it("formats a Date as YYYY-MM-DD in UTC", () => {
    expect(utcToday(new Date("2026-11-16T00:00:00Z"))).toBe("2026-11-16");
  });
  it("uses UTC even near local midnight", () => {
    expect(utcToday(new Date("2026-11-16T23:59:59Z"))).toBe("2026-11-16");
  });
});

describe("newChallenge", () => {
  it("stamps today's UTC date as opens_at and carries prompt_id + scoring_version", () => {
    const c = newChallenge("sleeper-agents", "v1", new Date("2026-11-16T12:00:00Z"));
    expect(c.prompt_id).toBe("sleeper-agents");
    expect(c.scoring_version).toBe("v1");
    expect(c.opens_at).toBe("2026-11-16");
  });
  it("mints a uuid-shaped id on each call", () => {
    const a = newChallenge("p", "v1").id!;
    const b = newChallenge("p", "v1").id!;
    expect(a).toMatch(/^[0-9a-f-]{36}$/);
    expect(b).toMatch(/^[0-9a-f-]{36}$/);
    expect(a).not.toBe(b);
  });
});
