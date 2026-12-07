import { describe, expect, it } from "vitest";
import { engineConflict, resolveEngine, ENGINE_DISPL_TOLERANCE_L, buildEngineLabel } from "../write";

describe("engineConflict (D57)", () => {
  it("vPIC 4.6L V8 vs EPA 6.0L V8: conflict (displacement mismatch)", () => {
    expect(engineConflict(
      { cylinders: 8, displacementL: 4.6 },
      { cylinders: 8, displacementL: 6.0 },
    )).toBe(true);
  });

  it("vPIC 3.6L V6 vs EPA 3.6L V6: no conflict", () => {
    expect(engineConflict(
      { cylinders: 6, displacementL: 3.6 },
      { cylinders: 6, displacementL: 3.6 },
    )).toBe(false);
  });

  it("cylinders mismatch is a conflict even when displacement matches", () => {
    expect(engineConflict(
      { cylinders: 6, displacementL: 3.0 },
      { cylinders: 4, displacementL: 3.0 },
    )).toBe(true);
  });

  it("within the 0.2L tolerance: no conflict (2.0L vs 2.1L)", () => {
    expect(engineConflict(
      { cylinders: 4, displacementL: 2.0 },
      { cylinders: 4, displacementL: 2.1 },
    )).toBe(false);
  });

  it("just over the 0.2L tolerance: conflict", () => {
    const over = ENGINE_DISPL_TOLERANCE_L + 0.01;
    expect(engineConflict(
      { cylinders: 4, displacementL: 2.0 },
      { cylinders: 4, displacementL: 2.0 + over },
    )).toBe(true);
  });

  it("missing vPIC values: never a conflict (nothing to disagree about)", () => {
    expect(engineConflict(
      { cylinders: null, displacementL: null },
      { cylinders: 8, displacementL: 6.0 },
    )).toBe(false);
  });

  it("missing EPA values: never a conflict", () => {
    expect(engineConflict(
      { cylinders: 8, displacementL: 6.0 },
      { cylinders: null, displacementL: null },
    )).toBe(false);
  });
});

describe("resolveEngine (D57)", () => {
  it("no conflict -> keeps vPIC values, source=vpic", () => {
    const r = resolveEngine(
      { cylinders: 6, displacementL: 3.6 },
      { cylinders: 6, displacementL: 3.6 }, true,
    );
    expect(r.cylinders).toBe(6);
    expect(r.displacementL).toBe(3.6);
    expect(r.source).toBe("vpic");
    expect(r.conflict).toBe(false);
  });

  it("conflict + EPA confident -> EPA overrides, source=epa_override", () => {
    const r = resolveEngine(
      { cylinders: 8, displacementL: 4.6 },
      { cylinders: 8, displacementL: 6.0 }, true,
    );
    expect(r.cylinders).toBe(8);
    expect(r.displacementL).toBe(6.0);
    expect(r.source).toBe("epa_override");
    expect(r.conflict).toBe(true);
  });

  it("conflict + EPA uncertain -> keeps vPIC values; flag still set", () => {
    const r = resolveEngine(
      { cylinders: 8, displacementL: 4.6 },
      { cylinders: 8, displacementL: 6.0 }, false,
    );
    expect(r.cylinders).toBe(8);
    expect(r.displacementL).toBe(4.6);
    expect(r.source).toBe("vpic");
    expect(r.conflict).toBe(true);
  });

  it("rounds displacement to the stored numeric(4,2) precision (W8: 3.999 -> 4)", () => {
    expect(resolveEngine({ cylinders: 8, displacementL: 3.999 }, null, true).displacementL).toBe(4);
    expect(resolveEngine({ cylinders: 8, displacementL: 4.6 }, { cylinders: 8, displacementL: 5.967 }, true).displacementL).toBe(5.97);
  });

  it("no EPA at all -> keeps vPIC values, no conflict", () => {
    const r = resolveEngine(
      { cylinders: 6, displacementL: 3.6 }, null, true,
    );
    expect(r.cylinders).toBe(6);
    expect(r.displacementL).toBe(3.6);
    expect(r.conflict).toBe(false);
  });
});

describe("buildEngineLabel (D57)", () => {
  it("V8 at 6.0L", () => { expect(buildEngineLabel(6.0, 8, "v")).toBe("6.0L V8"); });
  it("inline 6 at 3.0L", () => { expect(buildEngineLabel(3.0, 6, "inline")).toBe("3.0L I6"); });
  it("flat-6 at 3.4L", () => { expect(buildEngineLabel(3.4, 6, "flat")).toBe("3.4L flat-6"); });
  it("W12 at 6.0L", () => { expect(buildEngineLabel(6.0, 12, "w")).toBe("6.0L W12"); });
  it("rotary with rotor count", () => { expect(buildEngineLabel(1.3, 2, "rotary")).toBe("1.3L 2-rotor"); });
  it("unknown config falls back to '<cyl>cyl'", () => { expect(buildEngineLabel(2.0, 4, "unknown")).toBe("2.0L 4cyl"); });
  it("null config also falls back", () => { expect(buildEngineLabel(2.0, 4, null)).toBe("2.0L 4cyl"); });
  it("only displacement known", () => { expect(buildEngineLabel(2.0, null, "v")).toBe("2.0L"); });
  it("only cylinders known", () => { expect(buildEngineLabel(null, 8, "v")).toBe("V8"); });
  it("nothing known returns null", () => { expect(buildEngineLabel(null, null, "v")).toBeNull(); });
});
