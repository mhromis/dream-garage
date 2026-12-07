// The carimage pin path: no resolve call, no body-mismatch silhouette,
// the pinned slugs/year go to the render, the listing color goes
// through the color map. All upstream I/O is mocked.
import { beforeEach, describe, expect, it, vi } from "vitest";

const resolveVehicle = vi.fn();
const fetchRender = vi.fn();
vi.mock("../client", () => ({
  isEnabled: () => true,
  resolveVehicle: (...a: unknown[]) => resolveVehicle(...a),
  fetchOptions: async () => null,
  fetchRender: (...a: unknown[]) => fetchRender(...a),
}));
vi.mock("../cache", () => ({
  readResolveCache: async () => ({ entries: {} }),
  writeResolveEntry: async () => {},
  toCacheEntry: (v: unknown) => v,
  fromCacheEntry: (v: unknown) => v,
  readOptionsCache: async () => ({ fetchedAt: 0, colorPresets: ["white", "black", "silver", "green"], views: [] }),
  writeOptionsCache: async () => {},
  resolveKey: () => "k",
}));
const tryReserve = vi.fn(async () => ({ ok: true }));
vi.mock("../budget", () => ({
  tryReserve: (...a: unknown[]) => tryReserve(...(a as [])),
  persistHeaders: async () => {},
}));

const { runPipeline } = await import("../orchestrator");

const PASSAT = { year: 2003, make: "VOLKSWAGEN", model: "Passat", trim: "W8 4Motion", body: "Wagon" };
const PIN = { make: "volkswagen", model: "passat-variant", year: 2001, view: "front-3-4" };

beforeEach(() => {
  resolveVehicle.mockReset(); fetchRender.mockReset(); tryReserve.mockClear();
  fetchRender.mockResolvedValue({ kind: "ok", bytes: new Uint8Array([1]), contentType: "image/webp", used: 15, included: 30 });
});

describe("runPipeline with a carimage pin", () => {
  it("renders the pinned vehicle, skips resolve and the wagon check, maps green", async () => {
    const out = await runPipeline({ ...PASSAT, color: "Green", pin: PIN });
    expect(out.kind).toBe("carimage");
    expect(resolveVehicle).not.toHaveBeenCalled();
    expect(fetchRender).toHaveBeenCalledTimes(1);
    expect(fetchRender.mock.calls[0][0]).toMatchObject({
      makeSlug: "volkswagen", modelSlug: "passat-variant", year: 2001, view: "front-3-4", colorPreset: "green",
    });
    expect(tryReserve).toHaveBeenCalledWith("volkswagen|passat-variant|2001", "green", "front-3-4");
  });

  it("without a pin the same wagon still gets the body-mismatch silhouette", async () => {
    resolveVehicle.mockResolvedValue({ kind: "ok", vehicle: { makeSlug: "volkswagen", modelSlug: "passat", year: 2003, confidence: "high", displayMake: "", displayModel: "" } });
    const out = await runPipeline({ ...PASSAT, color: "Green" });
    expect(out).toEqual({ kind: "silhouette", reason: "body_mismatch" });
    expect(fetchRender).not.toHaveBeenCalled();
  });
});
