import { describe, expect, it } from "vitest";
import {
  colorFamilyScore, DEFAULT_COLOR_FAMILY_TABLE, toColorFamily,
  manualOffered, naturallyAspirated, isSpecialEngine, isPassengerBody,
} from "../tables";

describe("color family mapping", () => {
  it("maps raw colors to families", () => {
    expect(toColorFamily("Brilliant Silver Metallic")).toBe("silver");
    expect(toColorFamily("Jet Black")).toBe("black");
    expect(toColorFamily("Midnight Sapphire")).toBe("blue");
    expect(toColorFamily("Cherry Red")).toBe("red");
    expect(toColorFamily("Honeybee Gold")).toBe("yellow");
    expect(toColorFamily("Mystery Rose")).toBeNull();
  });
  it("colorFamilyScore uses the default table by default", () => {
    expect(colorFamilyScore("white")).toBe(100);
    expect(colorFamilyScore("Pearl White")).toBe(100);
    expect(colorFamilyScore("blue")).toBe(60);
    expect(colorFamilyScore("red")).toBe(20);
    expect(colorFamilyScore(null)).toBeNull();
    expect(colorFamilyScore("mystery", DEFAULT_COLOR_FAMILY_TABLE)).toBeNull();
  });
});

describe("manualOffered: M-prefix codes only; null for unknown", () => {
  it("non-empty with an M-prefix code -> true", () => {
    expect(manualOffered(["M6"])).toBe(true);
    expect(manualOffered(["M7"])).toBe(true);
    expect(manualOffered(["M6", "SA6"])).toBe(true);
  });
  it("non-empty with NO M code -> false (not unknown; we know what's offered)", () => {
    expect(manualOffered(["SA8"])).toBe(false);
    expect(manualOffered(["AM7"])).toBe(false);
    expect(manualOffered(["A8"])).toBe(false);
    expect(manualOffered(["AV"])).toBe(false);
    expect(manualOffered(["SA6", "AM6"])).toBe(false);
  });
  it("empty list / null / undefined -> null (unknown; D51 'no' vs 'unknown')", () => {
    expect(manualOffered([])).toBeNull();
    expect(manualOffered(null)).toBeNull();
    expect(manualOffered(undefined)).toBeNull();
  });
});

describe("naturallyAspirated", () => {
  it("'na' -> true", () => { expect(naturallyAspirated("na")).toBe(true); });
  it("'turbo' / 'supercharged' / 'twincharged' -> false (all forced induction)", () => {
    expect(naturallyAspirated("turbo")).toBe(false);
    expect(naturallyAspirated("supercharged")).toBe(false);
    expect(naturallyAspirated("twincharged")).toBe(false);
  });
  it("'none' (electric) -> false (never NA)", () => {
    expect(naturallyAspirated("none")).toBe(false);
  });
  it("'unknown' and null -> null", () => {
    expect(naturallyAspirated("unknown")).toBeNull();
    expect(naturallyAspirated(null)).toBeNull();
    expect(naturallyAspirated(undefined)).toBeNull();
  });
});

describe("isSpecialEngine: rotary / flat-6 / V10 / V12 / W12 only", () => {
  it("rotary -> true (cylinders ignored)", () => {
    expect(isSpecialEngine("rotary", 2)).toBe(true);
    expect(isSpecialEngine("rotary", null)).toBe(true);
  });
  it("flat + 6 -> true (Porsche 911, Cayman)", () => {
    expect(isSpecialEngine("flat", 6)).toBe(true);
  });
  it("flat + 4 -> false (every Subaru), explicitly excluded", () => {
    expect(isSpecialEngine("flat", 4)).toBe(false);
  });
  it("v + 10 or v + 12 -> true", () => {
    expect(isSpecialEngine("v", 10)).toBe(true);
    expect(isSpecialEngine("v", 12)).toBe(true);
  });
  it("w + 12 -> true (Audi/Bentley W12)", () => {
    expect(isSpecialEngine("w", 12)).toBe(true);
  });
  it("v + 6 / v + 8 / inline + 6 -> false", () => {
    expect(isSpecialEngine("v", 6)).toBe(false);
    expect(isSpecialEngine("v", 8)).toBe(false);
    expect(isSpecialEngine("inline", 6)).toBe(false);
    expect(isSpecialEngine("inline", 4)).toBe(false);
  });
  it("'none' -> false (electric, no engine)", () => {
    expect(isSpecialEngine("none", null)).toBe(false);
    expect(isSpecialEngine("none", 0)).toBe(false);
  });
  it("'unknown' layout -> null (cannot decide)", () => {
    expect(isSpecialEngine("unknown", 6)).toBeNull();
    expect(isSpecialEngine(null, 6)).toBeNull();
  });
  it("layout known but cylinders unknown (and needed) -> null", () => {
    expect(isSpecialEngine("v", null)).toBeNull();
    expect(isSpecialEngine("flat", null)).toBeNull();
    expect(isSpecialEngine("w", null)).toBeNull();
    expect(isSpecialEngine("inline", null)).toBeNull();
  });
});

describe("isPassengerBody", () => {
  it("passenger-car bodies true", () => {
    for (const b of ["coupe","convertible","sedan","hatchback","wagon"] as const) {
      expect(isPassengerBody(b)).toBe(true);
    }
  });
  it("suv / truck / van / minivan / unknown false", () => {
    for (const b of ["suv","truck","van","minivan","unknown"] as const) {
      expect(isPassengerBody(b)).toBe(false);
    }
    expect(isPassengerBody(null)).toBe(false);
  });
});
