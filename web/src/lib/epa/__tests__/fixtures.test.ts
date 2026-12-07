// Fixture tests for the three cars that came back EPA UNMATCHED in the
// browser (2023 Genesis G70, 2007 Toyota FJ Cruiser, 2006 Porsche
// Cayman S). Mocks cachedJson at module boundary so listOptions,
// listModels and getVehicle all resolve through the fixture.

import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../http/cachedFetch", () => ({
  cachedJson: vi.fn(),
  TTL_INDEFINITE: Number.POSITIVE_INFINITY,
  TTL_7D_SEC: 7 * 24 * 3600,
  TTL_24H_SEC: 24 * 3600,
}));

import { pickBestVehicle, type FeOption, type FeVehicle } from "../fueleconomy";
import { cachedJson } from "../../http/cachedFetch";

type Fixture = {
  directOptions: Record<string, FeOption[]>;    // keyed by EPA model name
  models: string[];
  vehicles: Record<string, Partial<FeVehicle>>; // keyed by option value id
};

function install(fx: Fixture) {
  vi.mocked(cachedJson).mockImplementation(async (o) => {
    if (o.provider === "epa-options") {
      const [, , modelKey] = o.key.split("__");
      const entry = Object.entries(fx.directOptions).find(
        ([m]) => m.toUpperCase() === modelKey,
      );
      return (entry?.[1] ?? []) as unknown as never;
    }
    if (o.provider === "epa-models") {
      return fx.models as unknown as never;
    }
    if (o.provider === "epa-vehicle") {
      return (fx.vehicles[o.key] ?? {}) as unknown as never;
    }
    return undefined as unknown as never;
  });
}

beforeEach(() => {
  vi.mocked(cachedJson).mockReset();
});

describe("pickBestVehicle via model-variant fallback", () => {
  it("Genesis G70 2023: direct empty, picks G70 AWD 2.0L", async () => {
    install({
      directOptions: {
        G70: [],
        "G70 AWD": [
          { text: "Auto AWD 2.0L 4cyl", value: "47100" },
          { text: "Auto AWD 3.3L 6cyl", value: "47101" },
        ],
        "G70 RWD": [{ text: "Auto RWD 2.0L 4cyl", value: "47102" }],
      },
      models: ["G70 AWD", "G70 RWD", "G80 AWD"],
      vehicles: {
        "47100": { id: "47100", city08: 21, highway08: 28, comb08: 24, displ: 2.0, cylinders: 4, trany: "Auto (S8)", drive: "All-Wheel Drive" },
        "47101": { id: "47101", city08: 17, highway08: 25, comb08: 20, displ: 3.3, cylinders: 6, trany: "Auto (S8)", drive: "All-Wheel Drive" },
        "47102": { id: "47102", city08: 22, highway08: 30, comb08: 25, displ: 2.0, cylinders: 4, trany: "Auto (S8)", drive: "Rear-Wheel Drive" },
      },
    });
    const r = await pickBestVehicle(2023, "Genesis", "G70", {
      displacementL: 2.0, cylinders: 4, transmission: "Automatic 8", drivetrain: "AWD",
    });
    expect(r.best?.id).toBe("47100");
    expect(r.modelsTried).toContain("G70 AWD");
    expect(r.optionCount).toBe(3);
    expect(r.best?.comb08).toBe(24);
  });

  it("Toyota FJ Cruiser 2007: direct empty, picks 4WD variant on 4WD hint", async () => {
    install({
      directOptions: {
        "FJ Cruiser": [],
        "FJ Cruiser 2WD": [{ text: "Auto 4.0L 6cyl 2WD", value: "25000" }],
        "FJ Cruiser 4WD": [
          { text: "Manual 4.0L 6cyl 4WD", value: "25001" },
          { text: "Auto 4.0L 6cyl 4WD", value: "25002" },
        ],
      },
      models: ["4Runner 2WD", "FJ Cruiser 2WD", "FJ Cruiser 4WD", "RAV4 4WD"],
      vehicles: {
        "25000": { id: "25000", city08: 16, highway08: 21, comb08: 18, displ: 4.0, cylinders: 6, trany: "Automatic 5-spd", drive: "2-Wheel Drive" },
        "25001": { id: "25001", city08: 16, highway08: 19, comb08: 17, displ: 4.0, cylinders: 6, trany: "Manual 6-spd", drive: "4-Wheel Drive" },
        "25002": { id: "25002", city08: 15, highway08: 19, comb08: 17, displ: 4.0, cylinders: 6, trany: "Automatic 5-spd", drive: "4-Wheel Drive" },
      },
    });
    const r = await pickBestVehicle(2007, "Toyota", "FJ Cruiser", {
      displacementL: 4.0, cylinders: 6, transmission: "Automatic 5", drivetrain: "4WD",
    });
    expect(r.best?.id).toBe("25002");
    expect(r.modelsTried).toEqual(expect.arrayContaining([
      "FJ Cruiser", "FJ Cruiser 2WD", "FJ Cruiser 4WD",
    ]));
  });

  it("Porsche Cayman 2006: direct empty, picks Cayman S", async () => {
    install({
      directOptions: {
        Cayman: [],
        "Cayman S": [{ text: "Manual 3.4L 6cyl", value: "22000" }],
      },
      models: ["Boxster", "Boxster S", "Cayenne", "Cayman S", "911"],
      vehicles: {
        "22000": { id: "22000", city08: 18, highway08: 26, comb08: 21, displ: 3.4, cylinders: 6, trany: "Manual 6-spd", drive: "Rear-Wheel Drive" },
      },
    });
    const r = await pickBestVehicle(2006, "Porsche", "Cayman", {
      displacementL: 3.4, cylinders: 6, transmission: "Manual 6", drivetrain: "RWD",
    });
    expect(r.best?.id).toBe("22000");
    expect(r.modelUsed).toBe("Cayman S");
    expect(r.modelsTried).toEqual(["Cayman", "Cayman S"]);
    expect(r.optionCount).toBe(1);
    expect(r.uncertain).toBe(false);
  });

  it("Genesis G70 2023 with real vPIC hints (3.3L V6, empty drivetrain): picks AWD 3.3T, uncertain", async () => {
    // Realistic scenario. vPIC leaves drivetrain empty, so AWD and
    // RWD variants both score the same on displ+cyl, producing a tie
    // at the top. We still return the top-scoring vehicle (G70 AWD
    // 3.3T) with uncertain=true rather than returning null.
    install({
      directOptions: {
        G70: [],
        "G70 AWD": [
          { text: "Auto (S8), 6 cyl, 3.3 L, Turbo", value: "45186" },
          { text: "Auto (S8), 4 cyl, 2.0 L, Turbo", value: "45202" },
        ],
        "G70 RWD": [
          { text: "Auto (S8), 6 cyl, 3.3 L, Turbo", value: "45187" },
          { text: "Auto (S8), 4 cyl, 2.0 L, Turbo", value: "45188" },
        ],
      },
      models: ["Electrified G80", "G70 AWD", "G70 RWD", "G80 AWD", "G80 RWD"],
      vehicles: {
        "45186": { id: "45186", city08: 17, highway08: 26, comb08: 20, displ: 3.3, cylinders: 6, trany: "Automatic (S8)", drive: "All-Wheel Drive" },
        "45202": { id: "45202", city08: 22, highway08: 30, comb08: 25, displ: 2.0, cylinders: 4, trany: "Automatic (S8)", drive: "All-Wheel Drive" },
        "45187": { id: "45187", city08: 18, highway08: 27, comb08: 21, displ: 3.3, cylinders: 6, trany: "Automatic (S8)", drive: "Rear-Wheel Drive" },
        "45188": { id: "45188", city08: 23, highway08: 31, comb08: 26, displ: 2.0, cylinders: 4, trany: "Automatic (S8)", drive: "Rear-Wheel Drive" },
      },
    });
    const r = await pickBestVehicle(2023, "GENESIS", "G70", {
      // Real vPIC output for 2023 G70 3.3T VIN. Drivetrain is empty.
      displacementL: 3.3, cylinders: 6, transmission: "", drivetrain: "",
    });
    expect(r.best).not.toBeNull();
    expect(r.optionCount).toBe(4);
    // AWD 3.3T wins the (tied) displ+cyl scoring vs RWD 3.3T.
    expect(r.best?.displ).toBe(3.3);
    expect(r.best?.cylinders).toBe(6);
    expect(r.uncertain).toBe(true);
    expect(r.modelsTried).toEqual(expect.arrayContaining(["G70", "G70 AWD", "G70 RWD"]));
    // Explain-the-rejection: the 2.0T options lose on displacement
    // even though they share transmission type and drivetrain.
  });

  it("FJ Cruiser 2007 with real vPIC hints (4WD, empty transmission): picks a 4WD option, uncertain", async () => {
    // vPIC gives DriveType "4WD/4-Wheel Drive/4x4" and empty
    // TransmissionStyle for this FJ Cruiser VIN. Both 4WD variants
    // (Auto, Manual) score the same on displ+cyl+drive, so the top
    // is uncertain but non-null.
    install({
      directOptions: {
        "FJ Cruiser": [],
        "FJ Cruiser 2WD": [{ text: "Auto 5-spd, 6 cyl, 4.0 L", value: "23036" }],
        "FJ Cruiser 4WD": [
          { text: "Auto 5-spd, 6 cyl, 4.0 L", value: "23034" },
          { text: "Man 6-spd, 6 cyl, 4.0 L", value: "23035" },
        ],
      },
      models: ["4Runner 2WD", "4Runner 4WD", "FJ Cruiser 2WD", "FJ Cruiser 4WD"],
      vehicles: {
        "23036": { id: "23036", city08: 17, highway08: 21, comb08: 19, displ: 4.0, cylinders: 6, trany: "Automatic 5-spd", drive: "2-Wheel Drive" },
        "23034": { id: "23034", city08: 15, highway08: 19, comb08: 17, displ: 4.0, cylinders: 6, trany: "Automatic 5-spd", drive: "4-Wheel Drive" },
        "23035": { id: "23035", city08: 16, highway08: 19, comb08: 17, displ: 4.0, cylinders: 6, trany: "Manual 6-spd", drive: "4-Wheel Drive" },
      },
    });
    const r = await pickBestVehicle(2007, "TOYOTA", "FJ Cruiser", {
      // Real vPIC output: drivetrain is "4WD/4-Wheel Drive/4x4",
      // transmission is empty.
      displacementL: 4.0, cylinders: 6, transmission: "", drivetrain: "4WD/4-Wheel Drive/4x4",
    });
    expect(r.best).not.toBeNull();
    expect(r.optionCount).toBe(3);
    // A 4WD vehicle beats the 2WD (which loses the drive-match
    // point), even though all three share displ+cyl.
    expect(r.best?.drive).toMatch(/4-Wheel/);
    expect(r.uncertain).toBe(true);
    expect(r.modelsTried).toEqual(expect.arrayContaining([
      "FJ Cruiser", "FJ Cruiser 2WD", "FJ Cruiser 4WD",
    ]));
  });

  it("returns EPA UNMATCHED when no variant yields options either", async () => {
    install({
      directOptions: { Phantom: [] },
      models: ["Something Else", "Other Thing"],
      vehicles: {},
    });
    const r = await pickBestVehicle(2099, "Noone", "Phantom", {
      displacementL: null, cylinders: null, transmission: "", drivetrain: "",
    });
    expect(r.best).toBeNull();
    expect(r.optionCount).toBe(0);
  });
});
