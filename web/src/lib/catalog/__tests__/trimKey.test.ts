import { describe, expect, it } from "vitest";
import { normalizeTrim, pickTrim } from "../trimKey";

describe("normalizeTrim", () => {
  it("lowercases, strips spaces and hyphens", () => {
    expect(normalizeTrim("Challenge Stradale")).toBe("challengestradale");
    expect(normalizeTrim("SRT-10")).toBe("srt10");
    expect(normalizeTrim("  CS  ")).toBe("cs");
    expect(normalizeTrim("c s")).toBe("cs");
  });
  it("null/undefined -> empty", () => {
    expect(normalizeTrim(null)).toBe("");
    expect(normalizeTrim(undefined)).toBe("");
  });
});

describe("pickTrim", () => {
  it("vPIC trim wins and is stored with original case", () => {
    const r = pickTrim("M340i", null);
    expect(r.value).toBe("M340i");
    expect(r.source).toBe("vpic");
    expect(r.normalized).toBe("m340i");
    expect(r.check_me).toBe(false);
  });

  it("vPIC blank, listing trim wins", () => {
    const r = pickTrim(null, "Challenge Stradale");
    expect(r.value).toBe("Challenge Stradale");
    expect(r.source).toBe("listing");
    expect(r.normalized).toBe("challengestradale");
  });

  it("both blank -> null, source 'none', no check_me", () => {
    const r = pickTrim(null, null);
    expect(r.value).toBeNull();
    expect(r.source).toBe("none");
    expect(r.check_me).toBe(false);
  });

  it("vPIC comma-list, listing matches one option -> pick the matching option (vpic source)", () => {
    const r = pickTrim("Base, S", "s");
    expect(r.value).toBe("S");
    expect(r.source).toBe("vpic");
    expect(r.value_raw).toBe("Base, S");
    expect(r.listing_raw).toBe("s");
    expect(r.check_me).toBe(false);
  });

  it("vPIC comma-list, listing does NOT match any option -> null, check_me=true", () => {
    const r = pickTrim("Base, S, R", "GTS");
    expect(r.value).toBeNull();
    expect(r.source).toBe("none");
    expect(r.check_me).toBe(true);
    expect(r.value_raw).toBe("Base, S, R");
    expect(r.listing_raw).toBe("GTS");
  });

  it("vPIC comma-list, no listing trim -> null, check_me=true", () => {
    const r = pickTrim("Base, S", null);
    expect(r.value).toBeNull();
    expect(r.check_me).toBe(true);
  });

  it("casing never shifts the stored value", () => {
    const r = pickTrim("i8", null);
    expect(r.value).toBe("i8");
  });
});
