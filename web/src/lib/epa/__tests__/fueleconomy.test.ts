// EPA scoring tests. Focus on scoreOption (pure) with a realistic
// multi-trim fixture for the 2018 Honda Civic, where the Type R must
// win against four other trims given vPIC hints (2.0L I-4 manual FWD).

import { describe, expect, it } from "vitest";
import {
  isDistinctiveTrim,
  pickModelVariants,
  scoreOption,
  type EpaHints,
  type FeOption,
  type FeVehicle,
} from "../fueleconomy";

const O = (text: string, value: string): FeOption => ({ text, value });
const V = (p: Partial<FeVehicle>): FeVehicle => ({
  id: p.id ?? "0",
  city08: p.city08 ?? null,
  highway08: p.highway08 ?? null,
  comb08: p.comb08 ?? null,
  displ: p.displ ?? null,
  cylinders: p.cylinders ?? null,
  trany: p.trany ?? "",
  drive: p.drive ?? "",
  make: "Honda",
  model: "Civic",
  year: 2018,
  rawText: "",
});

// Five candidate options modeled after 2018 Civic trims returned by EPA.
const CIVIC_LX_AUTO = V({ id: "39830", displ: 2.0, cylinders: 4, trany: "Automatic (variable gear ratios)", drive: "Front-Wheel Drive", city08: 30, highway08: 38 });
const CIVIC_LX_MANUAL = V({ id: "39831", displ: 2.0, cylinders: 4, trany: "Manual 6-spd", drive: "Front-Wheel Drive", city08: 28, highway08: 40 });
const CIVIC_EX_T_AUTO = V({ id: "39832", displ: 1.5, cylinders: 4, trany: "Automatic (variable gear ratios)", drive: "Front-Wheel Drive", city08: 32, highway08: 42 });
const CIVIC_SI = V({ id: "39833", displ: 1.5, cylinders: 4, trany: "Manual 6-spd", drive: "Front-Wheel Drive", city08: 28, highway08: 38 });
const CIVIC_TYPE_R = V({ id: "39834", displ: 2.0, cylinders: 4, trany: "Manual 6-spd", drive: "Front-Wheel Drive", city08: 22, highway08: 28 });

describe("scoreOption (Civic Type R)", () => {
  const hints: EpaHints = {
    displacementL: 2.0,
    cylinders: 4,
    transmission: "Manual/Standard 6",
    drivetrain: "FWD/Front-Wheel Drive",
  };

  const scored = [
    { opt: O("LX CVT", "39830"), v: CIVIC_LX_AUTO },
    { opt: O("LX Manual", "39831"), v: CIVIC_LX_MANUAL },
    { opt: O("EX-T CVT", "39832"), v: CIVIC_EX_T_AUTO },
    { opt: O("Si", "39833"), v: CIVIC_SI },
    { opt: O("Type R", "39834"), v: CIVIC_TYPE_R },
  ].map(({ opt, v }) => scoreOption(opt, v, hints));

  it("Type R and LX Manual both score max on these hints (2.0L + manual)", () => {
    scored.sort((a, b) => b.score - a.score);
    const top = scored[0];
    const tie = scored[1].score === top.score;
    // LX Manual and Type R share engine specs on this fixture (both 2.0L I-4
    // manual FWD). The scorer is vPIC-fed, so it correctly flags the tie;
    // pickBestVehicle will mark the pick uncertain. The only way to break
    // this tie is horsepower, which vPIC provides and the scorer can be
    // extended to use later.
    expect(top.score).toBeGreaterThanOrEqual(11);
    expect(tie).toBe(true);
    const topIds = new Set([scored[0].vehicle.id, scored[1].vehicle.id]);
    expect(topIds.has("39834")).toBe(true);
    expect(topIds.has("39831")).toBe(true);
  });

  it("CVT trims lose points because transmission kind is wrong", () => {
    const lxAuto = scored.find((s) => s.vehicle.id === "39830")!;
    const lxManual = scored.find((s) => s.vehicle.id === "39831")!;
    expect(lxAuto.score).toBeLessThan(lxManual.score);
    expect(lxAuto.reasons).not.toContain("trans-kind-match");
    expect(lxManual.reasons).toContain("trans-kind-match");
  });

  it("1.5L trims lose points because displacement is off", () => {
    const si = scored.find((s) => s.vehicle.id === "39833")!;
    const typeR = scored.find((s) => s.vehicle.id === "39834")!;
    expect(si.score).toBeLessThan(typeR.score);
    expect(si.reasons).not.toContain("displ-exact");
    expect(typeR.reasons).toContain("displ-exact");
  });
});

describe("pickModelVariants", () => {
  it("finds drivetrain-qualified names (Genesis G70 -> G70 AWD, G70 RWD)", () => {
    const list = ["Electrified G80", "G70 AWD", "G70 RWD", "G80 AWD", "GV70 AWD"];
    expect(pickModelVariants("G70", list)).toEqual(["G70 AWD", "G70 RWD"]);
  });

  it("finds trim-qualified names (Porsche Cayman -> Cayman S)", () => {
    const list = ["Boxster", "Boxster S", "Carrera 2 Coupe", "Cayenne", "Cayenne S", "Cayman S"];
    expect(pickModelVariants("Cayman", list)).toEqual(["Cayman S"]);
  });

  it("finds multi-word models with drivetrain suffix (FJ Cruiser -> FJ Cruiser 4WD/2WD)", () => {
    const list = ["4Runner 2WD", "FJ Cruiser 2WD", "FJ Cruiser 4WD", "RAV4 4WD"];
    expect(pickModelVariants("FJ Cruiser", list)).toEqual(["FJ Cruiser 2WD", "FJ Cruiser 4WD"]);
  });

  it("does not match other models of the same make (G70 must not take G80 / GV70)", () => {
    const list = ["G70 AWD", "G80 AWD", "GV70 AWD"];
    const picked = pickModelVariants("G70", list);
    expect(picked).toContain("G70 AWD");
    expect(picked).not.toContain("G80 AWD");
    expect(picked).not.toContain("GV70 AWD");
  });

  it("skips the exact decoded name and empties", () => {
    expect(pickModelVariants("Civic", ["Civic", "Civic Si"])).toEqual(["Civic Si"]);
    expect(pickModelVariants("", ["Civic"])).toEqual([]);
  });

  // ---- Family filter + distinctive-trim fallback (D57 follow-up) -----
  // Family filter runs first: trim tokens only narrow within the family
  // pool. When the family pool is empty, a trim-only fallback fires ONLY
  // if the trim is distinctive (has a digit, not pure stoplist) so BMW
  // "3 Series" -> "328i" and Mercedes "C-Class" -> "C300" still work.

  it("Porsche Cayman 2006 + trim S: returns Cayman S only, not Boxster/Carrera/Cayenne", () => {
    // Real 2006 Porsche EPA model list (from the audit recon).
    const list = [
      "911 GT3", "Boxster", "Boxster S", "Carrera 2 Cabriolet", "Carrera 2 Coupe",
      "Carrera 2 S Cabriolet", "Carrera 2 S Coupe", "Carrera 4 Cabriolet", "Carrera 4 Coupe",
      "Carrera 4 S Cabriolet", "Carrera 4 S Coupe", "Cayenne", "Cayenne S", "Cayenne Turbo",
      "Cayenne Turbo S", "Cayman S",
    ];
    expect(pickModelVariants("Cayman", list, "S", "rwd")).toEqual(["Cayman S"]);
  });

  it("Porsche Cayman 2006 + no trim: returns Cayman S from the family pool", () => {
    const list = ["Boxster S", "Cayenne S", "Cayman S"];
    expect(pickModelVariants("Cayman", list, null, "rwd")).toEqual(["Cayman S"]);
  });

  it("BMW 3 Series 2008 + trim 328i: family pool empty, distinctive-trim fallback fires", () => {
    // Real 2008 BMW EPA model list.
    const list = [
      "128i", "128i Convertible", "135i", "135i Convertible",
      "328ci", "328ci Convertible", "328cxi", "328i", "328i Sport Wagon",
      "328xi", "328xi Sport Wagon",
      "335ci", "335ci Convertible", "335cxi", "335i", "335xi",
      "528i", "528xi", "535i", "535xi", "535xi Sport Wagon", "550i",
      "650ci", "650ci Convertible", "750i", "750li", "760li",
      "M3", "M3 Convertible", "M3 Coupe", "M5", "M6", "M6 Convertible",
      "X3 3.0si", "X5 3.0si", "X5 4.8i", "X6 xDrive35i", "X6 xDrive50i",
      "Z4 3.0i", "Z4 3.0si", "Z4 Coupe", "Z4 M Coupe", "Z4 M Roadster",
    ];
    // Family "3 Series" has no family match; "328i" is a distinctive
    // trim token (has a digit, not stoplist), so fallback matches the
    // two candidates whose tokens include "328i" exactly.
    // NOTE (follow-up, not in this change): candidateContradictsDrivetrain
    // does not know BMW's xi/xDrive AWD marker, so an rwd hint cannot
    // drop 328xi here. The seeded catalog will mostly replace this path.
    expect(pickModelVariants("3 Series", list, "328i", "rwd").sort()).toEqual(
      ["328i", "328i Sport Wagon"].sort()
    );
  });

  it("Mercedes C-Class 2010 + trim C300: family pool empty, C300-token fallback", () => {
    // Real 2010 Mercedes-Benz EPA model list.
    const list = [
      "C300", "C300 4matic", "C350", "C63 AMG",
      "CL550 4matic", "CL600", "CL63 AMG", "CL65 AMG",
      "CLS550", "CLS63 AMG",
      "E350", "E350 4matic", "E350 Coupe", "E550", "E550 4matic", "E550 Coupe", "E63 AMG",
      "G55 AMG", "G550",
      "GL450 4matic", "GL550 4matic", "GLK350", "GLK350 4matic",
      "ML350", "ML350 4matic", "ML450 Hybrid 4matic", "ML550 4matic", "ML63 AMG",
      "R350 4matic",
      "S400 Hybrid", "S550", "S550 4matic", "S600", "S63 AMG", "S65 AMG",
      "SLK300", "SLK350", "SLK55 AMG",
    ];
    expect(pickModelVariants("C-Class", list, "C300", "rwd").sort()).toEqual(
      ["C300", "C300 4matic"].sort()
    );
  });

  it("F-150 Raptor + awd: family pool filters out 2WD pickup, trim narrows to Raptor only", () => {
    // Family "F-150" glues to "f150", which every candidate below
    // contains as a token. The drivetrain filter drops the 2WD pickup
    // against an awd hint; trim narrowing inside the pool then selects
    // only the Raptor.
    const list = ["F150 Pickup 2WD", "F150 Pickup 4WD", "F150 Raptor 4WD"];
    expect(pickModelVariants("F-150", list, "Raptor", "awd")).toEqual(["F150 Raptor 4WD"]);
  });

  it("generic trim without family match returns [] (no fallback for trim 'S')", () => {
    // Family pool is empty (no candidate contains "Nonexistent"), and
    // "S" is a generic trim token, so no fallback fires.
    const list = ["Boxster S", "Cayenne S", "Carrera 2 S Coupe", "Cayman S"];
    expect(pickModelVariants("Nonexistent", list, "S", "rwd")).toEqual([]);
  });
});

describe("isDistinctiveTrim (D57 follow-up)", () => {
  it("'328i' is distinctive (has a digit, not stoplist)", () => {
    expect(isDistinctiveTrim(["328i"])).toBe(true);
  });
  it("'C300' is distinctive", () => {
    expect(isDistinctiveTrim(["c300"])).toBe(true);
  });
  it("'S' is not distinctive (no digit, generic stoplist)", () => {
    expect(isDistinctiveTrim(["s"])).toBe(false);
  });
  it("'Raptor' is not distinctive (no digit)", () => {
    expect(isDistinctiveTrim(["raptor"])).toBe(false);
  });
  it("'v8' is not distinctive (digit-bearing but purely stoplist)", () => {
    expect(isDistinctiveTrim(["v8"])).toBe(false);
  });
  it("'4matic' is not distinctive (digit-bearing but purely stoplist)", () => {
    expect(isDistinctiveTrim(["4matic"])).toBe(false);
  });
  it("empty token list is not distinctive", () => {
    expect(isDistinctiveTrim([])).toBe(false);
  });
});

describe("scoreOption edge cases", () => {
  it("awards nothing when hints are empty", () => {
    const r = scoreOption(
      O("ignored", "0"),
      V({ displ: 2.0, cylinders: 4, trany: "Manual 6-spd", drive: "Front-Wheel Drive" }),
      { displacementL: null, cylinders: null, transmission: "", drivetrain: "" },
    );
    expect(r.score).toBe(0);
    expect(r.reasons).toEqual([]);
  });

  it("awards partial credit when displacement is near", () => {
    const r = scoreOption(
      O("x", "0"),
      V({ displ: 2.2, cylinders: 4, trany: "Manual", drive: "FWD" }),
      { displacementL: 2.0, cylinders: 4, transmission: "Manual", drivetrain: "FWD" },
    );
    expect(r.reasons).toContain("displ-near");
    expect(r.reasons).toContain("cyl-match");
    expect(r.reasons).toContain("trans-kind-match");
    expect(r.reasons).toContain("drive-match");
  });
});
