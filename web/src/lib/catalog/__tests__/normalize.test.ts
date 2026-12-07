// Normalizers used by the write path: drivetrain code, vPIC
// TransmissionStyle code, and the shared EPA fuel-economy trany mapper.

import { describe, expect, it } from "vitest";
import { normalizeDrivetrain, normalizeVpicTransmission } from "../write";
import { normalizeTransmission, pickModelVariants, scoreOption, engineMatches } from "../../epa/fueleconomy";
import type { FeOption, FeVehicle } from "../../epa/fueleconomy";

describe("normalizeDrivetrain (D55, body-aware)", () => {
  it("'RWD/Rear-Wheel Drive' -> rwd regardless of body", () => {
    expect(normalizeDrivetrain("RWD/Rear-Wheel Drive", "sedan")).toBe("rwd");
    expect(normalizeDrivetrain("RWD/Rear-Wheel Drive", "truck")).toBe("rwd");
  });
  it("'AWD/All-Wheel Drive' -> awd regardless of body", () => {
    expect(normalizeDrivetrain("AWD/All-Wheel Drive", "sedan")).toBe("awd");
    expect(normalizeDrivetrain("AWD/All-Wheel Drive", "truck")).toBe("awd");
  });
  it("'4WD/4-Wheel Drive/4x4' + truck -> 4wd", () => {
    expect(normalizeDrivetrain("4WD/4-Wheel Drive/4x4", "truck")).toBe("4wd");
  });
  it("'4WD/4-Wheel Drive/4x4' + suv -> 4wd", () => {
    expect(normalizeDrivetrain("4WD/4-Wheel Drive/4x4", "suv")).toBe("4wd");
  });
  it("'4WD/4-Wheel Drive/4x4' + coupe (GT-R case) -> awd", () => {
    expect(normalizeDrivetrain("4WD/4-Wheel Drive/4x4", "coupe")).toBe("awd");
  });
  it("'4WD/4-Wheel Drive/4x4' + sedan -> awd", () => {
    expect(normalizeDrivetrain("4WD/4-Wheel Drive/4x4", "sedan")).toBe("awd");
  });
  it("'4WD' with no body known -> awd (passenger default)", () => {
    expect(normalizeDrivetrain("4WD")).toBe("awd");
  });
  it("listing '2 wheel drive - front' -> fwd", () => {
    expect(normalizeDrivetrain("2 wheel drive - front", "hatchback")).toBe("fwd");
  });
  it("listing '2 wheel drive - rear' -> rwd", () => {
    expect(normalizeDrivetrain("2 wheel drive - rear", "sedan")).toBe("rwd");
  });
  it("listing 'All wheel drive' (Autotrader) -> awd", () => {
    expect(normalizeDrivetrain("All wheel drive", "coupe")).toBe("awd");
  });
  it("listing '4 wheel drive' + truck -> 4wd", () => {
    expect(normalizeDrivetrain("4 wheel drive", "truck")).toBe("4wd");
  });
  it("'FWD' and 'Front-Wheel Drive' -> fwd", () => {
    expect(normalizeDrivetrain("FWD")).toBe("fwd");
    expect(normalizeDrivetrain("Front-Wheel Drive")).toBe("fwd");
  });
  it("blank / unknown -> null", () => {
    expect(normalizeDrivetrain(null)).toBeNull();
    expect(normalizeDrivetrain("")).toBeNull();
    expect(normalizeDrivetrain("mystery")).toBeNull();
  });
});

describe("normalizeVpicTransmission (D43 fallback)", () => {
  it("'Manual 6' -> M6", () => {
    expect(normalizeVpicTransmission("Manual 6")).toBe("M6");
  });
  it("'Manual/Standard 6' -> M6", () => {
    expect(normalizeVpicTransmission("Manual/Standard 6")).toBe("M6");
  });
  it("'Automatic 8' -> A8", () => {
    expect(normalizeVpicTransmission("Automatic 8")).toBe("A8");
  });
  it("'Continuously Variable Transmission (CVT)' -> AV", () => {
    expect(normalizeVpicTransmission("Continuously Variable Transmission (CVT)")).toBe("AV");
  });
  it("'Automated Manual Transmission (AMT) 7' -> SA7", () => {
    expect(normalizeVpicTransmission("Automated Manual Transmission (AMT) 7")).toBe("SA7");
  });
  it("blank -> null", () => {
    expect(normalizeVpicTransmission(null)).toBeNull();
    expect(normalizeVpicTransmission("")).toBeNull();
  });
});

describe("EPA fueleconomy normalizeTransmission", () => {
  it("'Manual 6-spd' -> M6", () => {
    expect(normalizeTransmission("Manual 6-spd")).toBe("M6");
  });
  it("'Automatic 6-spd' -> A6", () => {
    expect(normalizeTransmission("Automatic 6-spd")).toBe("A6");
  });
  it("'Automatic 10-spd' -> A10 (two-digit speed)", () => {
    expect(normalizeTransmission("Automatic 10-spd")).toBe("A10");
  });

  // Automated manual family: AM codes, never SA.
  it("'Automatic (AM6)' -> AM6 (DCT / PDK / DSG)", () => {
    expect(normalizeTransmission("Automatic (AM6)")).toBe("AM6");
  });
  it("'Automatic (AM7)' -> AM7", () => {
    expect(normalizeTransmission("Automatic (AM7)")).toBe("AM7");
  });
  it("'Automatic (AM-S7)' -> AM7 (automated manual w/ sport mode)", () => {
    expect(normalizeTransmission("Automatic (AM-S7)")).toBe("AM7");
  });
  it("'Automatic (AM-S6)' -> AM6", () => {
    expect(normalizeTransmission("Automatic (AM-S6)")).toBe("AM6");
  });
  it("AM strings never collapse to SA", () => {
    for (const s of ["Automatic (AM6)", "Automatic (AM-S7)", "Automatic (AM7)"]) {
      expect(normalizeTransmission(s)!.startsWith("SA")).toBe(false);
    }
  });

  // Semi-auto planetary family: SA codes.
  it("'Automatic (S8)' -> SA8 (ZF 8HP in sport mode)", () => {
    expect(normalizeTransmission("Automatic (S8)")).toBe("SA8");
  });
  it("'Automatic (S6)' -> SA6", () => {
    expect(normalizeTransmission("Automatic (S6)")).toBe("SA6");
  });
  it("'Automatic (AS8)' -> SA8", () => {
    expect(normalizeTransmission("Automatic (AS8)")).toBe("SA8");
  });

  // CVT family.
  it("'Automatic (AV-S6)' -> AV (CVT with fake gears)", () => {
    expect(normalizeTransmission("Automatic (AV-S6)")).toBe("AV");
  });
  it("'Automatic (variable gear ratios)' -> AV", () => {
    expect(normalizeTransmission("Automatic (variable gear ratios)")).toBe("AV");
  });

  it("blank -> null", () => {
    expect(normalizeTransmission("")).toBeNull();
    expect(normalizeTransmission("junk")).toBeNull();
  });
});

describe("pickModelVariants (family + trim matching)", () => {
  it("2021 BMW family '3 Series' + trim 'M340i' matches 'M340i' and 'M340i xDrive'", () => {
    const candidates = ["330i", "M340i", "M340i xDrive", "M3", "M3 Competition"];
    const r = pickModelVariants("3 Series", candidates, "M340i");
    expect(r).toEqual(["M340i", "M340i xDrive"]);
  });

  it("2019 Ford family 'F-150' + trim 'Raptor' returns ONLY Raptor entries (trim-match priority)", () => {
    const candidates = ["F150 Pickup 2WD", "F150 Pickup 4WD", "F150 RAPTOR 4WD", "F150 2WD BASE PAYLOAD LT TIRE", "Mustang"];
    const r = pickModelVariants("F-150", candidates, "Raptor");
    expect(r).toEqual(["F150 RAPTOR 4WD"]);
  });

  it("4WD drivetrain hint rejects a '2WD' candidate even on a family match", () => {
    const candidates = ["F150 Pickup 2WD", "F150 Pickup 4WD", "F150 2WD BASE PAYLOAD LT TIRE"];
    const r = pickModelVariants("F-150", candidates, null, "4WD/4-Wheel Drive/4x4");
    expect(r).toEqual(["F150 Pickup 4WD"]);
  });

  it("unknown drivetrain filters nothing (family match still returns both)", () => {
    const candidates = ["F150 Pickup 2WD", "F150 Pickup 4WD"];
    const r = pickModelVariants("F-150", candidates, null);
    expect(r).toEqual(["F150 Pickup 2WD", "F150 Pickup 4WD"]);
  });

  it("falls back to family matches when no trim match exists", () => {
    const candidates = ["F150 Pickup 2WD", "F150 Pickup 4WD"];
    const r = pickModelVariants("F-150", candidates, "Lariat");
    expect(r).toEqual(["F150 Pickup 2WD", "F150 Pickup 4WD"]);
  });

  it("family alone still works when EPA files the car under the family", () => {
    const candidates = ["FJ Cruiser 2WD", "FJ Cruiser 4WD", "Camry"];
    const r = pickModelVariants("FJ Cruiser", candidates);
    expect(r).toEqual(["FJ Cruiser 2WD", "FJ Cruiser 4WD"]);
  });

  it("trim-only match does NOT pick unrelated 'M3' when trim is 'M340i'", () => {
    const candidates = ["M3", "M3 Competition", "M340i", "M340i xDrive"];
    const r = pickModelVariants("3 Series", candidates, "M340i");
    expect(r).not.toContain("M3");
    expect(r).not.toContain("M3 Competition");
  });
});

// For the engine filter described by Max: same EPA model containing a
// 2.0 I4 automatic AND a 3.0 I6 manual -> the 2.0 hint returns only
// the automatic. engineMatches is private; exercise it via scoreOption
// here, and via collectTransmissions behavior in a stub integration
// test below.
describe("EPA engine filter (displacement + cylinders)", () => {
  const opt: FeOption = { text: "", value: "x" };
  const auto20: FeVehicle = {
    id: "a", city08: null, highway08: null, comb08: null,
    displ: 2.0, cylinders: 4, trany: "Automatic (S8)", drive: "", make: "", model: "", year: null, rawText: "",
  };
  const man30: FeVehicle = {
    id: "m", city08: null, highway08: null, comb08: null,
    displ: 3.0, cylinders: 6, trany: "Manual 6-spd", drive: "", make: "", model: "", year: null, rawText: "",
  };
  it("2.0/I4 hint accepts the 2.0 auto, rejects the 3.0 manual", () => {
    // engineMatches is the filter collectTransmissions applies.
    const hints = { displacementL: 2.0, cylinders: 4, transmission: "", drivetrain: "" };
    expect(engineMatches(auto20, hints)).toBe(true);
    expect(engineMatches(man30, hints)).toBe(false);
    // Score also shows the filter's intent.
    const a = scoreOption(opt, auto20, hints);
    expect(a.reasons).toContain("displ-exact");
    expect(a.reasons).toContain("cyl-match");
  });

  it("null hint: filter passes through (no engine info to use)", () => {
    expect(engineMatches(auto20, { displacementL: null, cylinders: null, transmission: "", drivetrain: "" })).toBe(true);
    expect(engineMatches(man30, { displacementL: null, cylinders: null, transmission: "", drivetrain: "" })).toBe(true);
  });
});
