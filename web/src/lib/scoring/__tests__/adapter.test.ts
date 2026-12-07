import { describe, expect, it } from "vitest";
import { toScoreCarInput } from "../adapter";
import type { Car } from "../../car/types";
import type { CatalogVariant } from "../../catalog/types";

const NOW = new Date("2026-11-16T00:00:00Z");

function baseCar(over: Partial<Car> = {}): Car {
  const f = <T>(v: T | null, source = "vpic") => ({ value: v, source, verified: false });
  return {
    vin: "WP0AB29826U780123",
    intakeMode: "link",
    originalInput: "", finalLink: "",
    year: f(2006), make: f("Porsche"), model: f("Cayman"), trim: f("S"), bodyStyle: f("Coupe"),
    engine: f("3.4L flat-6"), horsepower: f(258),  // raw vPIC -- NOT what the adapter reads
    drivetrain: f("rwd"), transmission: f("Manual"),
    displacementL: f(3.4), cylinders: f(6),
    fuelEconomyCity: f(18), fuelEconomyHwy: f(26), fuelEconomyCombined: f(21),
    price: f(28000), miles: f(50000), color: f("Silver"), title: f(""), sourceSite: f(""),
    priceVerified: true, verifiedPrice: f(28000), verifiedBy: f("active"), lastSeen: f("2026-11-16"),
    recallCount: f(0), recallCampaigns: [], recallsByName: [], crashRating: f(""),
    errors: [],
    ...over,
  };
}

function baseVariant(over: Partial<CatalogVariant> = {}): CatalogVariant {
  return {
    id: 101, generation_id: 10, year: 2006, trim: "S", phase: "987.1",
    body: "coupe", doors: 2, drivetrain: "rwd", fuel_type: "gasoline",
    engine: "3.4L flat-6", cylinders: 6, displacement_l: 3.4,
    horsepower: 295,      // the D52-resolved value
    curb_weight_lb: 2976, // EPA-sourced
    chassis_code: "987.1",
    transmissions_available: ["M6", "SA5"],
    engine_configuration: "flat", aspiration: "na",
    provenance: {
      horsepower: { source: "epa_test_car_list", confidence: "medium" },
      curb_weight_lb: { source: "epa_test_car_list", confidence: "medium" },
    },
    ...over,
  };
}

describe("toScoreCarInput", () => {
  it("reads HP and weight from the catalog variant, not from car.horsepower (Cayman S: 295, not 258)", () => {
    const si = toScoreCarInput({
      car: baseCar(), variant: baseVariant(), generationId: 10, commonness: null, now: NOW,
    });
    expect(si.horsepower).toBe(295);
    expect(si.horsepower_estimated).toBe(false);
    expect(si.curb_weight_lb).toBe(2976);
    expect(si.curb_weight_estimated).toBe(false);
  });

  it("marks est. when the variant provenance says ai_web_estimate", () => {
    const v = baseVariant({
      provenance: {
        horsepower: { source: "ai_web_estimate", confidence: "low" },
        curb_weight_lb: { source: "ai_web_estimate", confidence: "low" },
      },
    });
    const si = toScoreCarInput({ car: baseCar(), variant: v, generationId: 10, commonness: null, now: NOW });
    expect(si.horsepower_estimated).toBe(true);
    expect(si.curb_weight_estimated).toBe(true);
  });

  it("drops suspect_zero commonness to null (treated as missing)", () => {
    const si = toScoreCarInput({
      car: baseCar(), variant: baseVariant(), generationId: 10,
      commonness: { activeCount: 0, status: "suspect_zero" }, now: NOW,
    });
    expect(si.commonness_n).toBeNull();
  });

  it("passes ok commonness through", () => {
    const si = toScoreCarInput({
      car: baseCar(), variant: baseVariant(), generationId: 10,
      commonness: { activeCount: 92, status: "ok" }, now: NOW,
    });
    expect(si.commonness_n).toBe(92);
  });

  it("populates spec facts (drivetrain / aspiration / layout / cylinders / transmissions) from the variant", () => {
    const si = toScoreCarInput({
      car: baseCar(), variant: baseVariant(), generationId: 10, commonness: null, now: NOW,
    });
    expect(si.drivetrain).toBe("rwd");
    expect(si.aspiration).toBe("na");
    expect(si.engine_configuration).toBe("flat");
    expect(si.cylinders).toBe(6);
    expect(si.transmissions_available).toEqual(["M6", "SA5"]);
    expect(si.body).toBe("coupe");
  });

  it("computes miles_per_year with vehicle age from model_year (adapter formula)", () => {
    const si = toScoreCarInput({
      car: baseCar({ miles: { value: 100000, source: "", verified: false } }),
      variant: baseVariant({ year: 2015 }),
      generationId: 10, commonness: null, now: NOW,
    });
    // age = max(1, 2026 - 2015 + 1) = 12; 100000 / 12 ~= 8333.33
    expect(si.miles_per_year).toBeCloseTo(100000 / 12, 6);
  });

  it("passes twincharged aspiration through (Volvo T6, M-B Kompressor-plus-turbo)", () => {
    const si = toScoreCarInput({
      car: baseCar(),
      variant: baseVariant({ aspiration: "twincharged" }),
      generationId: 10, commonness: null, now: NOW,
    });
    expect(si.aspiration).toBe("twincharged");
  });

  it("v1 defaults: coolLists=0, definingTrim=false (not yet populated)", () => {
    const si = toScoreCarInput({
      car: baseCar(), variant: baseVariant(), generationId: 10, commonness: null, now: NOW,
    });
    expect(si.coolLists).toBe(0);
    expect(si.definingTrim).toBe(false);
  });
});

describe("toScoreCarInput price", () => {
  it("no page price -> uses the Verify price (G8: page had none, Verify $38,171)", () => {
    const car = baseCar({ price: { value: null, source: "none", verified: false }, verifiedPrice: { value: 38171, source: "marketcheck_active", verified: false } });
    expect(toScoreCarInput({ car, variant: baseVariant(), generationId: 10, commonness: null, now: NOW }).price).toBe(38171);
  });
  it("page price wins", () => {
    const car = baseCar({ price: { value: 28000, source: "page", verified: false }, verifiedPrice: { value: 27000, source: "marketcheck_active", verified: false } });
    expect(toScoreCarInput({ car, variant: baseVariant(), generationId: 10, commonness: null, now: NOW }).price).toBe(28000);
  });
});
