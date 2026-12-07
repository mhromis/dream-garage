import { describe, expect, it } from "vitest";
import { toCardView } from "../cardView";
import type { Car, Field } from "../../car/types";

function f<T>(value: T | null, source = "nhtsa_vpic", verified = false, uncertain?: boolean): Field<T> {
  return { value, source, verified, uncertain };
}

const CAR: Car = {
  vin: "1ZVHT88S985136623", intakeMode: "link", originalInput: "u", finalLink: "https://example.com/x",
  year: f(2008), make: f("FORD"), model: f("Mustang"), trim: f("Shelby GT500"), bodyStyle: f("Coupe"),
  engine: f(""), horsepower: f(500), drivetrain: f("Rear-Wheel Drive", "epa"), transmission: f("Manual 6-spd", "epa"),
  displacementL: f(5.4), cylinders: f(8),
  fuelEconomyCity: f(14, "epa"), fuelEconomyHwy: f(20, "epa"), fuelEconomyCombined: f(16, "epa"),
  price: f(47030, "intake_autotrader"), miles: f(9589, "intake_page"), color: f("Black", "intake_page"),
  title: f("Used 2008 Ford Mustang Shelby GT500", "intake_page"),
  sourceSite: f("autotrader", "intake"),
  priceVerified: false,
  verifiedPrice: f<number>(null, "marketcheck_pending"),
  verifiedBy: f<string>(null, "marketcheck_pending"),
  lastSeen: f<string>(null, "marketcheck_pending"),
  recallCount: f(8, "nhtsa_recalls"),
  recallCampaigns: ["21E013000"],
  recallsByName: [{ name: "MUSTANG", campaigns: ["21E013000"] }],
  crashRating: f<string>(null, "nhtsa_safety_pending"),
  errors: [],
};

describe("toCardView", () => {
  it("builds a readable title line", () => {
    expect(toCardView(CAR).titleLine).toBe("2008 FORD Mustang Shelby GT500");
  });

  it("marks null fields as unknown", () => {
    const v = toCardView(CAR);
    const engine = v.specs.find((r) => r.label === "Engine")!;
    expect(engine.isUnknown).toBe(true);
    expect(engine.value).toBe("unknown");
  });

  it("marks pending sources as isPending", () => {
    const v = toCardView(CAR);
    const crash = v.safety.find((r) => r.label === "Crash rating")!;
    expect(crash.isPending).toBe(true);
    const lastSeen = v.trust.find((r) => r.label === "Last seen")!;
    expect(lastSeen.isPending).toBe(true);
  });

  it("formats the price with currency and the mileage with commas", () => {
    const v = toCardView(CAR);
    const price = v.listing.find((r) => r.label === "Price")!;
    expect(price.value).toBe("$47,030");
    const miles = v.listing.find((r) => r.label === "Mileage")!;
    expect(miles.value).toBe("9,589 mi");
  });

  it("shows 'no price to verify' when price is null", () => {
    const car = { ...CAR, price: f<number>(null, "none") };
    const v = toCardView(car);
    const trust = v.trust.find((r) => r.label === "Price verification")!;
    expect(trust.value).toBe("no price to verify");
  });

  it("marks uncertain EPA matches", () => {
    const car = { ...CAR, fuelEconomyCity: f(22, "epa_uncertain", false, true) };
    const v = toCardView(car);
    const mpg = v.specs.find((r) => r.label === "MPG city")!;
    expect(mpg.uncertain).toBe(true);
  });

  it("surfaces recall per-name breakdown", () => {
    const v = toCardView(CAR);
    expect(v.recallsByName).toEqual([{ name: "MUSTANG", campaigns: ["21E013000"] }]);
  });

  it("exposes structured lookup fields for the image bank", () => {
    const v = toCardView(CAR);
    expect(v.lookup).toEqual({
      year: 2008, make: "FORD", model: "Mustang", trim: "Shelby GT500",
      color: "Black", bodyStyle: "Coupe",
    });
  });
});
