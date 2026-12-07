import { describe, expect, it } from "vitest";
import { assembleCar } from "../assemble";
import type { DecodedCar } from "../../nhtsa/decode";
import type { NhtsaResult } from "../../nhtsa";
import type { EpaMatch } from "../../epa/fueleconomy";
import type { IntakeResult } from "../../intake";

const DECODED: DecodedCar = {
  vin: "1M8GDM9AXKP042788",
  year: 2018,
  make: "HONDA",
  model: "Civic",
  trim: "Type R",
  bodyStyle: "Hatchback/Liftback/Notchback",
  engine: "K20C1 In-Line",
  horsepower: 306,
  drivetrain: "FWD/Front-Wheel Drive",
  transmission: "Manual 6",
  displacementL: 2.0,
  cylinders: 4,
  errorCode: "0",
  errorText: "",
};

const NHTSA: NhtsaResult = {
  decoded: DECODED,
  recallCount: 2,
  recallCampaigns: ["21V001000", "22V002000"],
  recallNamesAttempted: ["Civic", "CIVIC"],
  modelNameHits: ["Civic"],
  recallsByName: [{ name: "CIVIC", campaigns: ["21V001000", "22V002000"] }],
};

const EPA_CONF: EpaMatch = {
  best: { id: "39834", city08: 22, highway08: 28, comb08: 24, displ: 2.0, cylinders: 4, trany: "Manual 6", drive: "FWD", make: "Honda", model: "Civic", year: 2018, rawText: "Type R" },
  optionCount: 5, bestScore: 11, uncertain: false, attempted: 5, reasons: ["displ-exact","cyl-match","trans-kind-match","drive-match"],
  modelUsed: "Civic", modelsTried: ["Civic"],
};

const EPA_UNC: EpaMatch = {
  best: { id: "39834", city08: 22, highway08: 28, comb08: 24, displ: 2.0, cylinders: 4, trany: "Manual 6", drive: "FWD", make: "Honda", model: "Civic", year: 2018, rawText: "Type R" },
  optionCount: 5, bestScore: 4, uncertain: true, attempted: 5, reasons: [],
  modelUsed: "Civic", modelsTried: ["Civic"],
};

const INTAKE: IntakeResult = {
  inputUrl: "https://www.autotrader.com/x",
  finalUrl: "https://www.autotrader.com/x",
  redirectHops: 0,
  site: "autotrader",
  httpStatus: 200,
  method: "M2_html",
  blocked: false,
  suspectedBlock: false,
  manualOnly: false,
  vin: "1M8GDM9AXKP042788",
  vinCandidates: 1,
  vinAmbiguous: false,
  vinValidated: true,
  price: "28995",
  priceRaw: "$28,995",
  miles: "19205",
  color: "Championship White",
  title: "Used 2018 Honda Civic Type R",
  latencyMs: 712,
  errors: [],
};

describe("assembleCar", () => {
  it("fills identity, specs, and listing when every source succeeds", () => {
    const c = assembleCar({
      vin: "1M8GDM9AXKP042788",
      intakeMode: "link",
      originalInput: "https://www.autotrader.com/x",
      finalLink: "https://www.autotrader.com/x",
      intake: INTAKE,
      nhtsa: NHTSA,
      epa: EPA_CONF,
    });
    expect(c.year.value).toBe(2018);
    expect(c.make.value).toBe("HONDA");
    expect(c.model.value).toBe("Civic");
    expect(c.trim.value).toBe("Type R");
    expect(c.horsepower.value).toBe(306);
    expect(c.fuelEconomyCity.value).toBe(22);
    expect(c.fuelEconomyHwy.value).toBe(28);
    expect(c.fuelEconomyCity.uncertain).toBeUndefined();
    expect(c.price.value).toBe(28995);
    expect(c.miles.value).toBe(19205);
    expect(c.color.value).toBe("Championship White");
    expect(c.recallCount.value).toBe(2);
    expect(c.intakeMode).toBe("link");
    expect(c.priceVerified).toBe(false);
  });

  it("marks EPA fields uncertain when the match was uncertain", () => {
    const c = assembleCar({
      vin: "1M8GDM9AXKP042788",
      intakeMode: "link",
      originalInput: "u", finalLink: "u",
      intake: INTAKE, nhtsa: NHTSA, epa: EPA_UNC,
    });
    expect(c.fuelEconomyCity.source).toBe("epa_uncertain");
    expect(c.fuelEconomyCity.uncertain).toBe(true);
  });

  it("fills drivetrain and transmission from EPA when vPIC left them blank", () => {
    const decodedBlank: typeof DECODED = { ...DECODED, drivetrain: "", transmission: "" };
    const c = assembleCar({
      vin: "1M8GDM9AXKP042788",
      intakeMode: "link",
      originalInput: "u", finalLink: "u",
      intake: INTAKE,
      nhtsa: { ...NHTSA, decoded: decodedBlank },
      epa: EPA_CONF,
    });
    expect(c.drivetrain.value).toBe("FWD");
    expect(c.drivetrain.source).toBe("epa");
    expect(c.transmission.value).toBe("Manual 6");
    expect(c.transmission.source).toBe("epa");
  });

  it("keeps vPIC drivetrain/transmission when vPIC supplied them", () => {
    const c = assembleCar({
      vin: "1M8GDM9AXKP042788",
      intakeMode: "link",
      originalInput: "u", finalLink: "u",
      intake: INTAKE, nhtsa: NHTSA, epa: EPA_CONF,
    });
    expect(c.drivetrain.source).toBe("nhtsa_vpic");
    expect(c.transmission.source).toBe("nhtsa_vpic");
  });

  it("surfaces recall campaigns and per-name breakdown on the Car", () => {
    const n: NhtsaResult = {
      ...NHTSA,
      recallCount: 3,
      recallCampaigns: ["03V206000", "05V100000", "08V123000"],
      recallsByName: [
        { name: "MX-5", campaigns: [] },
        { name: "MIATA MX-5", campaigns: ["03V206000"] },
        { name: "MIATA", campaigns: ["05V100000", "08V123000"] },
      ],
    };
    const c = assembleCar({
      vin: "1M8GDM9AXKP042788",
      intakeMode: "link",
      originalInput: "u", finalLink: "u",
      intake: INTAKE, nhtsa: n, epa: EPA_CONF,
    });
    expect(c.recallCount.value).toBe(3);
    expect(c.recallCampaigns).toEqual(["03V206000", "05V100000", "08V123000"]);
    expect(c.recallsByName).toHaveLength(3);
    expect(c.recallsByName[2]).toEqual({ name: "MIATA", campaigns: ["05V100000", "08V123000"] });
  });

  it("leaves listing fields empty when intake is absent (VIN-only path)", () => {
    const c = assembleCar({
      vin: "1M8GDM9AXKP042788",
      intakeMode: "vin",
      originalInput: "1M8GDM9AXKP042788", finalLink: "",
      nhtsa: NHTSA, epa: EPA_CONF,
    });
    expect(c.price.value).toBeNull();
    expect(c.miles.value).toBeNull();
    expect(c.color.value).toBeNull();
    expect(c.fuelEconomyCity.value).toBe(22);
    expect(c.year.value).toBe(2018);
  });
});
