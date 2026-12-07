// Tests for the canonical body mapping (v0.2).

import { describe, expect, it } from "vitest";
import { mapBody, VPIC_BODY_MAP, GENERATION_BODY_OVERRIDE } from "../body";

describe("mapBody", () => {
  it("maps known vPIC values to their canonical", () => {
    expect(mapBody("Sedan/Saloon", "BMW", "3 Series", "G20")).toBe("sedan");
    expect(mapBody("Pickup", "FORD", "F-150", "P552")).toBe("truck");
    expect(mapBody("Minivan", "VOLKSWAGEN", "ID. Buzz", "1st gen")).toBe("minivan");
    expect(mapBody("Roadster", "MAZDA", "MX-5 Miata", "NA")).toBe("convertible");
    expect(mapBody("Crossover Utility Vehicle [CUV]", "HONDA", "CR-V", "RW")).toBe("suv");
    expect(mapBody("Sport Utility Truck [SUT]", "HUMMER", "H2 SUT", "GMT840")).toBe("truck");
    expect(mapBody("Cargo Van", "RAM", "ProMaster", "X250")).toBe("van");
    expect(mapBody("Limousine", "LINCOLN", "Town Car", "P73")).toBe("sedan");
  });

  it("returns unknown for non-passenger vPIC classes", () => {
    expect(mapBody("Motorcycle - Cruiser", "HARLEY-DAVIDSON", "X", "Y")).toBe("unknown");
    expect(mapBody("Bus - School Bus", "BLUE BIRD", "Vision", "V")).toBe("unknown");
    expect(mapBody("Truck-Tractor", "PETERBILT", "579", "X")).toBe("unknown");
    expect(mapBody("Incomplete - Chassis Cab (Single Cab)", "FORD", "F-550", "X")).toBe("unknown");
    expect(mapBody("Trailer", "GREAT DANE", "T", "X")).toBe("unknown");
  });

  it("per-generation override wins over the vPIC value", () => {
    // 987 Cayman: vPIC can say hatchback, canonical is coupe.
    expect(mapBody("Hatchback/Liftback/Notchback", "PORSCHE", "Cayman", "987")).toBe("coupe");
    // B9 A4 allroad: vPIC says SUV/MPV, canonical is wagon.
    expect(mapBody(
      "Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]",
      "AUDI", "A4 allroad", "B9",
    )).toBe("wagon");
    // Overrides exist as expected.
    expect(GENERATION_BODY_OVERRIDE["PORSCHE|Cayman|987"]).toBe("coupe");
    expect(GENERATION_BODY_OVERRIDE["AUDI|A4 allroad|B9"]).toBe("wagon");
  });

  it("unmapped (unknown to us) vPIC string -> 'unknown', not null", () => {
    expect(mapBody("Spaceship", "ACME", "X", "Y")).toBe("unknown");
    expect(mapBody("Weird New Body Class", "ACME", "X", "Y")).toBe("unknown");
  });

  it("empty or null vPIC -> null (nothing to canonicalize)", () => {
    expect(mapBody("", "BMW", "3 Series", "G20")).toBeNull();
    expect(mapBody(null, "BMW", "3 Series", "G20")).toBeNull();
    expect(mapBody(undefined, "BMW", "3 Series", "G20")).toBeNull();
  });

  it("vPIC map lookup is case-insensitive", () => {
    expect(mapBody("sedan/saloon", "BMW", "3 Series", "G20")).toBe("sedan");
    expect(mapBody("SEDAN/SALOON", "BMW", "3 Series", "G20")).toBe("sedan");
    expect(mapBody("cOuPe", "BMW", "M4", "G82")).toBe("coupe");
  });

  it("every value in VPIC_BODY_MAP is one of the canonical values", () => {
    const allowed = new Set([
      "coupe","convertible","sedan","hatchback","wagon","suv","truck","van","minivan","unknown",
    ]);
    for (const v of Object.values(VPIC_BODY_MAP)) {
      expect(allowed.has(v)).toBe(true);
    }
  });
});
