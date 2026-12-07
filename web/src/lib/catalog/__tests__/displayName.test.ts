import { describe, expect, it } from "vitest";
import { displayName, effectiveTrim } from "../displayName";
import type { CatalogGeneration, CatalogVariant } from "../types";

function g(code: string, family: string, name: string | null = null): CatalogGeneration {
  return {
    id: 1, make: "X", model_family: family, generation_code: code,
    generation_name: name, year_start: 2000, year_end: null, provenance: {},
  };
}
function v(trim: string | null, phase: string | null): CatalogVariant {
  return {
    id: 1, generation_id: 1, year: 2000, trim, phase, body: null,
    doors: null, drivetrain: null, fuel_type: null, engine: null,
    cylinders: null, displacement_l: null, horsepower: null,
    curb_weight_lb: null, chassis_code: null,
    transmissions_available: [], engine_configuration: null,
    aspiration: null, provenance: {},
  };
}

describe("displayName (structured-fields version)", () => {
  // The seven expected cases named in the spec change.
  it("VE G8 GXP (the preflight row: short chassis code + family + trim)", () => {
    const r = displayName(g("VE", "G8", "VE Pontiac G8 GXP"), v("GXP", null));
    expect(r).toEqual({ name: "VE G8 GXP", phaseTag: null });
  });

  it("987.1 Cayman S", () => {
    const r = displayName(g("987", "Cayman"), v("S", "987.1"));
    expect(r).toEqual({ name: "987.1 Cayman S", phaseTag: null });
  });

  it("G20 3 Series M340i (tag pre-LCI)", () => {
    const r = displayName(g("G20", "3 Series"), v("M340i", "pre-LCI"));
    expect(r).toEqual({ name: "G20 3 Series M340i", phaseTag: "pre-LCI" });
  });

  it("XF20 LS400 (family dropped because trim starts with LS)", () => {
    const r = displayName(g("XF20", "LS"), v("LS400", null));
    expect(r).toEqual({ name: "XF20 LS400", phaseTag: null });
  });

  it("P552 F-150 Raptor (tag facelift MY2018+)", () => {
    const r = displayName(g("P552", "F-150"), v("Raptor", "facelift MY2018+"));
    expect(r).toEqual({ name: "P552 F-150 Raptor", phaseTag: "facelift MY2018+" });
  });

  it("F131 360 Challenge Stradale", () => {
    const r = displayName(g("F131", "360"), v("Challenge Stradale", null));
    expect(r).toEqual({ name: "F131 360 Challenge Stradale", phaseTag: null });
  });

  it("ZB II Viper SRT-10", () => {
    const r = displayName(g("ZB II", "Viper"), v("SRT-10", null));
    expect(r).toEqual({ name: "ZB II Viper SRT-10", phaseTag: null });
  });

  it("ID. Buzz 1st Edition (tag '1st gen', ordinal code moved to tag)", () => {
    const r = displayName(g("1st gen", "ID. Buzz"), v("1st Edition", null));
    expect(r).toEqual({ name: "ID. Buzz 1st Edition", phaseTag: "1st gen" });
  });

  // Supporting cases.
  it("B9.5 A4 allroad (phase replaces code; trim null)", () => {
    const r = displayName(g("B9", "A4 allroad"), v(null, "B9.5"));
    expect(r).toEqual({ name: "B9.5 A4 allroad", phaseTag: null });
  });

  it("phase equal to generation_code counts as a code (no tag)", () => {
    const r = displayName(g("987", "Cayman"), v("S", "987"));
    expect(r).toEqual({ name: "987 Cayman S", phaseTag: null });
  });

  it("trim-starts-with-family is case and spacing insensitive", () => {
    // trim "ls 400" would also drop the family.
    const r = displayName(g("XF20", "LS"), v("ls 400", null));
    expect(r.name).toBe("XF20 ls 400");
  });

  it("empty trim: no trailing space", () => {
    const r = displayName(g("I12", "i8"), v(null, null));
    expect(r.name).toBe("I12 i8");
  });

  it("empty phase does not become a tag", () => {
    const r = displayName(g("G20", "3 Series"), v("M340i", ""));
    expect(r).toEqual({ name: "G20 3 Series M340i", phaseTag: null });
  });

  it("ordinal code with no family falls back cleanly (shouldn't happen, but safe)", () => {
    const r = displayName(g("2nd gen", ""), v("GT", null));
    expect(r).toEqual({ name: "GT", phaseTag: "2nd gen" });
  });

  it("ordinal code AND descriptive phase: both land in the tag, joined with middle dot", () => {
    const r = displayName(g("1st gen", "ID. Buzz"), v("GTX", "facelift MY2028+"));
    expect(r).toEqual({
      name: "ID. Buzz GTX",
      phaseTag: "1st gen · facelift MY2028+",
    });
  });
});

describe("effectiveTrim (D57)", () => {
  function withAiTrim(variant: CatalogVariant, aiTrim: string | null): CatalogVariant {
    return { ...variant, provenance: { trim: { ai_trim_for_engine: aiTrim } } };
  }

  it("no provenance.trim.ai_trim_for_engine -> identity trim wins", () => {
    expect(effectiveTrim(v("Base", null))).toBe("Base");
  });

  it("ai_trim_for_engine present and non-empty -> AI trim wins", () => {
    expect(effectiveTrim(withAiTrim(v("Base", null), "GT"))).toBe("GT");
  });

  it("ai_trim_for_engine null or blank -> falls back to identity trim", () => {
    expect(effectiveTrim(withAiTrim(v("Base", null), null))).toBe("Base");
    expect(effectiveTrim(withAiTrim(v("Base", null), "   "))).toBe("Base");
  });

  it("displayName reads effectiveTrim: conflicted variant shows the AI trim", () => {
    const gen = g("VE", "G8");
    const variant = withAiTrim(v("Base", null), "GT");
    expect(displayName(gen, variant).name).toBe("VE G8 GT");
  });
});
