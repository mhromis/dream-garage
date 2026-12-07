// Legacy compatibility: a garage.json saved by v0.1 has no catalog
// block. It must load cleanly and render through cardView without
// throwing.

import { describe, expect, it } from "vitest";
import { validateGarageState } from "../persist";
import { toCardView } from "../cardView";
import { emptyField } from "../../car/types";
import type { Car } from "../../car/types";

function legacyCar(): Car {
  const emptyStr = emptyField<string>("nhtsa_vpic");
  const emptyNum = emptyField<number>("nhtsa_vpic");
  return {
    vin: "3MW5U7J05M8B33699",
    intakeMode: "vin",
    originalInput: "3MW5U7J05M8B33699",
    finalLink: "",
    year: { value: 2021, source: "nhtsa_vpic", verified: false },
    make: { value: "BMW", source: "nhtsa_vpic", verified: false },
    model: { value: "3 Series", source: "nhtsa_vpic", verified: false },
    trim: { value: "M340i", source: "nhtsa_vpic", verified: false },
    bodyStyle: { value: "Sedan", source: "nhtsa_vpic", verified: false },
    engine: emptyStr, horsepower: { value: 382, source: "nhtsa_vpic", verified: false },
    drivetrain: emptyStr, transmission: emptyStr,
    displacementL: emptyNum, cylinders: emptyNum,
    fuelEconomyCity: emptyNum, fuelEconomyHwy: emptyNum, fuelEconomyCombined: emptyNum,
    price: emptyNum, miles: emptyNum, color: emptyStr, title: emptyStr, sourceSite: emptyStr,
    priceVerified: false,
    verifiedPrice: emptyNum, verifiedBy: emptyStr, lastSeen: emptyStr,
    recallCount: emptyNum, recallCampaigns: [], recallsByName: [],
    crashRating: emptyStr,
    // No `catalog` field at all: this is the legacy shape.
    errors: [],
  };
}

describe("legacy garage.json without catalog block", () => {
  it("validateGarageState accepts a slot with no catalog on the car", () => {
    const state = {
      budget: null,
      slots: [
        { kind: "filled", originalInput: "3MW5U7J05M8B33699", car: legacyCar() },
        null, null,
      ],
    };
    const r = validateGarageState(state);
    expect(r.ok).toBe(true);
  });

  it("toCardView renders without a catalog block (status=unknown)", () => {
    const view = toCardView(legacyCar());
    expect(view.catalog.status).toBe("unknown");
    expect(view.catalog.name).toBeNull();
    expect(view.catalog.statusLine).toBe("");
    // vPIC fallback still shows the model.
    expect(view.titleLine).toContain("BMW");
  });
});
