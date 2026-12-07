// Orchestrator tests. Mock decode/recalls/models so we can drive the
// control flow without hitting the network or depending on the disk
// cache.

import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../decode", async () => {
  const actual = await vi.importActual<typeof import("../decode")>("../decode");
  return {
    ...actual,
    decodeVin: vi.fn(),
    normalizeDecode: actual.normalizeDecode,
  };
});
vi.mock("../recalls", () => ({
  recallsByVehicle: vi.fn(),
}));
vi.mock("../models", () => ({
  modelsForMakeYear: vi.fn(),
}));

import { getNhtsa } from "../index";
import { decodeVin } from "../decode";
import { recallsByVehicle } from "../recalls";
import { modelsForMakeYear } from "../models";

const DECODE_FORD: Awaited<ReturnType<typeof decodeVin>> = {
  Count: 1,
  Message: "ok",
  Results: [{
    Make: "FORD", Model: "Mustang", ModelYear: "2008",
    Trim: "Shelby GT500", Series: "GT500",
    BodyClass: "Coupe",
    EngineModel: "", EngineConfiguration: "",
    EngineHP: "500", DriveType: "", TransmissionStyle: "",
    TransmissionSpeeds: "", DisplacementL: "5.4", EngineCylinders: "8",
    ErrorCode: "0", ErrorText: "ok",
  }] as unknown as Awaited<ReturnType<typeof decodeVin>>["Results"],
};

const DECODE_MAZDA_2002: Awaited<ReturnType<typeof decodeVin>> = {
  Count: 1,
  Message: "ok",
  Results: [{
    Make: "MAZDA", Model: "MX-5", ModelYear: "2002", Trim: "",
    BodyClass: "Convertible",
  }] as unknown as Awaited<ReturnType<typeof decodeVin>>["Results"],
};

const recall = (campaign: string) => ({ NHTSACampaignNumber: campaign });

beforeEach(() => {
  vi.mocked(decodeVin).mockReset();
  vi.mocked(recallsByVehicle).mockReset();
  vi.mocked(modelsForMakeYear).mockReset();
});

describe("getNhtsa recall name handling", () => {
  it("uses only the decoded name when it returns recalls (no union across alternates)", async () => {
    vi.mocked(decodeVin).mockResolvedValue(DECODE_FORD);
    vi.mocked(recallsByVehicle).mockResolvedValue({
      Count: 3,
      results: [recall("08V001000"), recall("09V002000"), recall("10V003000")],
    });
    vi.mocked(modelsForMakeYear).mockResolvedValue(["MUSTANG", "GT500", "MUSTANG SHELBY"]);

    const r = await getNhtsa("1ZVHT88S985136623");

    expect(r.recallCount).toBe(3);
    expect(r.recallNamesAttempted).toEqual(["MUSTANG"]);
    expect(r.modelNameHits).toEqual(["MUSTANG"]);
    expect(r.recallsByName).toEqual([
      { name: "MUSTANG", campaigns: ["08V001000", "09V002000", "10V003000"] },
    ]);
    // Only one recalls call; no fallback probes.
    expect(vi.mocked(recallsByVehicle)).toHaveBeenCalledTimes(1);
    // No model-list call because we stopped early.
    expect(vi.mocked(modelsForMakeYear)).not.toHaveBeenCalled();
  });

  it("unions across overlapping fallback names when the decoded name returns zero (split-vocab)", async () => {
    vi.mocked(decodeVin).mockResolvedValue(DECODE_MAZDA_2002);
    // "MIATA MX-5" contains "MX-5" (overlap). Bare "MIATA" does not
    // overlap with "MX-5" so it is rejected per the Cayman rule.
    vi.mocked(modelsForMakeYear).mockResolvedValue(["MIATA MX-5", "MIATA"]);
    vi.mocked(recallsByVehicle)
      .mockResolvedValueOnce({ Count: 0, results: [] })                              // MX-5
      .mockResolvedValueOnce({ Count: 1, results: [recall("03V206000")] });          // MIATA MX-5

    const r = await getNhtsa("1M8GDM9AXKP042788");

    expect(r.recallNamesAttempted).toEqual(["MX-5", "MIATA MX-5"]);
    expect(r.recallCount).toBe(1);
    expect(r.recallCampaigns).toEqual(["03V206000"]);
    expect(r.modelNameHits).toEqual(["MIATA MX-5"]);
    expect(r.recallsByName).toEqual([
      { name: "MX-5", campaigns: [] },
      { name: "MIATA MX-5", campaigns: ["03V206000"] },
    ]);
  });

  it("returns zero without probing other models when decoded name is in NHTSA's list (Cayman regression)", async () => {
    // Real case: 2006 Porsche Cayman S. Decoded model "CAYMAN" is in
    // NHTSA's Porsche 2006 model list and returns zero recalls. We
    // must not probe CAYENNE / BOXSTER / 911 as fallbacks (they
    // return campaigns that belong to different vehicles).
    vi.mocked(decodeVin).mockResolvedValue({
      Count: 1, Message: "ok",
      Results: [{
        Make: "PORSCHE", Model: "Cayman", ModelYear: "2006", Trim: "S",
        BodyClass: "Coupe",
      }] as unknown as Awaited<ReturnType<typeof decodeVin>>["Results"],
    });
    vi.mocked(modelsForMakeYear).mockResolvedValue(["911", "BOXSTER", "CAYENNE", "CAYMAN"]);
    vi.mocked(recallsByVehicle).mockResolvedValueOnce({ Count: 0, results: [] });

    const r = await getNhtsa("WP0AB29806U780123");

    expect(r.recallNamesAttempted).toEqual(["CAYMAN"]);
    expect(r.recallCount).toBe(0);
    expect(r.recallCampaigns).toEqual([]);
    expect(r.modelNameHits).toEqual([]);
    // Only the decoded probe, no fallback probes, even though the
    // model list has three other Porsche models.
    expect(vi.mocked(recallsByVehicle)).toHaveBeenCalledTimes(1);
  });

  it("returns an empty result when the decoded year/make/model is missing", async () => {
    vi.mocked(decodeVin).mockResolvedValue({
      Count: 1, Message: "err",
      Results: [{ Make: "", Model: "", ModelYear: "" }] as unknown as Awaited<ReturnType<typeof decodeVin>>["Results"],
    });
    const r = await getNhtsa("X");
    expect(r.recallCount).toBe(0);
    expect(r.recallNamesAttempted).toEqual([]);
    expect(vi.mocked(recallsByVehicle)).not.toHaveBeenCalled();
  });

  it("does not inflate counts by fallback probing when the first name already hits (regression)", async () => {
    vi.mocked(decodeVin).mockResolvedValue(DECODE_FORD);
    vi.mocked(recallsByVehicle).mockResolvedValue({
      Count: 1, results: [recall("08V001000")],
    });
    const r = await getNhtsa("1ZVHT88S985136623");
    expect(r.recallCount).toBe(1);
    expect(vi.mocked(recallsByVehicle)).toHaveBeenCalledTimes(1);
  });
});
