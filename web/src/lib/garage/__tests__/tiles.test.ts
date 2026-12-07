import { describe, expect, it } from "vitest";
import { buildTiles, gearboxFromCodes, gearboxFromText, shortMiles } from "../tiles";
import { toCardView } from "../cardView";
import type { Car, Field } from "../../car/types";

describe("gearboxFromCodes (EPA codes, D43)", () => {
  it("maps single codes", () => {
    expect(gearboxFromCodes(["A7"])).toEqual({ value: "AT", sub: "7-SPEED" });
    expect(gearboxFromCodes(["M6"])).toEqual({ value: "MT", sub: "6-SPEED" });
    expect(gearboxFromCodes(["AM7"])).toEqual({ value: "DCT", sub: "7-SPEED" });
    expect(gearboxFromCodes(["SA8"])).toEqual({ value: "AT", sub: "8-SPEED" });
    expect(gearboxFromCodes(["AV"])).toEqual({ value: "CVT", sub: "GEARBOX" });
  });
  it("joins kinds; keeps the speed only when they agree", () => {
    expect(gearboxFromCodes(["M6", "SA6"])).toEqual({ value: "MT/AT", sub: "6-SPEED" });
    expect(gearboxFromCodes(["A5", "M6"])).toEqual({ value: "AT/MT", sub: "GEARBOX" });
  });
  it("empty or junk -> null", () => {
    expect(gearboxFromCodes([])).toBeNull();
    expect(gearboxFromCodes(null)).toBeNull();
    expect(gearboxFromCodes(["??"])).toBeNull();
  });
});

describe("gearboxFromText", () => {
  it("reads vPIC/EPA text", () => {
    expect(gearboxFromText("Manual 6-spd")).toEqual({ value: "MT", sub: "6-SPEED" });
    expect(gearboxFromText("Automatic (S6)")).toEqual({ value: "AT", sub: "6-SPEED" });
    expect(gearboxFromText(null)).toBeNull();
  });
});

describe("shortMiles", () => {
  it("shortens", () => {
    expect(shortMiles(9589)).toBe("9.6K");
    expect(shortMiles(128450)).toBe("128K");
    expect(shortMiles(null)).toBeNull();
  });
});

describe("buildTiles", () => {
  it("catalog variant wins for HP and gearbox (G8 GXP: car HP null)", () => {
    const t = buildTiles({
      catalogVariant: { horsepower: 415, transmissions_available: ["M6", "SA6"] },
      carHorsepower: null, carTransmission: "Automatic (S6)", miles: 48941,
    });
    expect(t).toEqual({ hp: "415", miles: "48.9K", gearbox: { value: "MT/AT", sub: "6-SPEED" } });
  });
  it("without a catalog hit, falls back to the car's fields", () => {
    const t = buildTiles({ catalogVariant: null, carHorsepower: 270, carTransmission: "Automatic (S5)", miles: null });
    expect(t).toEqual({ hp: "270", miles: null, gearbox: { value: "AT", sub: "5-SPEED" } });
  });
});

function f<T>(value: T | null, source = "s"): Field<T> {
  return { value, source, verified: false };
}

describe("toCardView tiles (CLS550: car HP and transmission null, catalog hit)", () => {
  it("reads HP and gearbox from the catalog variant", () => {
    const car = {
      vin: "WDDLJ7DB0CA000000", intakeMode: "vin", originalInput: "x", finalLink: "",
      year: f(2012), make: f("MERCEDES-BENZ"), model: f("CLS-Class"), trim: f("CLS550"), bodyStyle: f("Sedan"),
      engine: f(null), horsepower: f<number>(null), drivetrain: f(null), transmission: f<string>(null),
      displacementL: f(4.7), cylinders: f(8),
      fuelEconomyCity: f(null), fuelEconomyHwy: f(null), fuelEconomyCombined: f(null),
      price: f<number>(null), miles: f<number>(null), color: f(null), title: f(null), sourceSite: f(null),
      priceVerified: false, verifiedPrice: f<number>(null), verifiedBy: f<string>(null), lastSeen: f<string>(null),
      recallCount: f(0), recallCampaigns: [], recallsByName: [], crashRating: f<string>(null), errors: [],
      catalog: {
        read_at: "2026-12-07T00:00:00Z", variant_id: 63, generation_id: 1, commonness: null,
        read: {
          kind: "hit",
          generation: { id: 1, make: "MERCEDES-BENZ", model_family: "CLS-Class", generation_code: "C218" },
          variant: { id: 63, year: 2012, trim: "CLS550", horsepower: 402, transmissions_available: ["A7"] },
        },
      },
    } as unknown as Car;
    const v = toCardView(car);
    expect(v.tiles.hp).toBe("402");
    expect(v.tiles.gearbox).toEqual({ value: "AT", sub: "7-SPEED" });
    expect(v.tiles.miles).toBeNull();
  });
});
