import { describe, expect, it } from "vitest";
import {
  modelFamilyOf, normalizeFamily, sameFamily, findGenerationFor,
} from "../modelFamily";
import type { CatalogGeneration } from "../types";

function gen(code: string, make: string, family: string, y0: number, y1: number | null): CatalogGeneration {
  return {
    id: Math.floor(Math.random() * 1_000_000),
    make, model_family: family, generation_code: code, generation_name: null,
    year_start: y0, year_end: y1, provenance: {},
  };
}

describe("modelFamilyOf", () => {
  it("maps M340i -> 3 Series", () => {
    expect(modelFamilyOf("BMW", "M340i")).toBe("3 Series");
    expect(modelFamilyOf("bmw", "m340i")).toBe("3 Series");
  });
  it("maps Challenge Stradale -> 360", () => {
    expect(modelFamilyOf("FERRARI", "Challenge Stradale")).toBe("360");
  });
  it("maps LS400 -> LS", () => {
    expect(modelFamilyOf("LEXUS", "LS400")).toBe("LS");
  });
  it("passes through unmapped models", () => {
    expect(modelFamilyOf("PORSCHE", "Cayman")).toBe("Cayman");
    expect(modelFamilyOf("TOYOTA", "Supra")).toBe("Supra");
  });
});

describe("normalizeFamily / sameFamily", () => {
  it("case, spaces, and hyphens drop out", () => {
    expect(normalizeFamily("3 Series")).toBe("3series");
    expect(normalizeFamily("3-Series")).toBe("3series");
    expect(normalizeFamily("3Series")).toBe("3series");
    expect(sameFamily("3 Series", "3-Series")).toBe(true);
    expect(sameFamily("3 Series", "5 Series")).toBe(false);
  });
  it("empty strings never match (no all-empty collisions)", () => {
    expect(sameFamily("", "")).toBe(false);
  });
});

describe("findGenerationFor", () => {
  const gens: CatalogGeneration[] = [
    gen("G20", "BMW", "3 Series", 2019, null),
    gen("F30", "BMW", "3 Series", 2012, 2018),
    gen("987", "PORSCHE", "Cayman", 2006, 2012),
  ];
  it("matches on exact make, normalized family, year in range", () => {
    const r = findGenerationFor("BMW", "3-Series", 2021, gens);
    expect(r?.generation_code).toBe("G20");
  });
  it("picks the right year range when two generations share family", () => {
    expect(findGenerationFor("BMW", "3 Series", 2015, gens)?.generation_code).toBe("F30");
    expect(findGenerationFor("BMW", "3 Series", 2025, gens)?.generation_code).toBe("G20");
  });
  it("year outside both ranges -> null", () => {
    expect(findGenerationFor("BMW", "3 Series", 2000, gens)).toBeNull();
  });
  it("make must match exactly (no fuzzy makes)", () => {
    expect(findGenerationFor("TOYOTA", "3 Series", 2021, gens)).toBeNull();
  });
  it("different family never matches", () => {
    expect(findGenerationFor("BMW", "5 Series", 2021, gens)).toBeNull();
  });
});
