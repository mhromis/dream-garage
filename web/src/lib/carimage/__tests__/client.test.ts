// carimage client: all resolve confidence branches, 404, year
// mismatch, render 402, render success. fetch is mocked; no live
// calls. The key is set to a dummy and we assert it never leaks
// through the logger's call arguments.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRender, resolveVehicle } from "../client";

const OK_PAYLOAD = (year = 2008) => ({
  data: {
    params: {
      vehicle_id: "veh_abc",
      make: "ford",
      model: "mustang",
      year,
    },
    display: { make_name: "FORD", model_name: "MUSTANG" },
    confidence: "high",
  },
});

interface MockResponseInit {
  status?: number;
  jsonBody?: unknown;
  arrayBuffer?: () => Promise<ArrayBuffer>;
  headers?: Record<string, string>;
}

function mockFetchOnce(init: MockResponseInit) {
  const headers = new Headers(init.headers ?? {});
  const status = init.status ?? 200;
  const resp = {
    ok: status >= 200 && status < 300,
    status,
    headers,
    json: async () => init.jsonBody ?? {},
    arrayBuffer: init.arrayBuffer ?? (async () => new ArrayBuffer(0)),
  } as unknown as Response;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(resp));
  return resp;
}

describe("resolveVehicle", () => {
  beforeEach(() => { process.env.CARIMAGE_API_KEY = "test-key-NEVER-LEAK"; });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("high confidence -> ok", async () => {
    mockFetchOnce({ status: 200, jsonBody: OK_PAYLOAD() });
    const r = await resolveVehicle({ year: 2008, make: "Ford", model: "Mustang", trim: "Shelby GT500" });
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") {
      expect(r.vehicle.makeSlug).toBe("ford");
      expect(r.vehicle.modelSlug).toBe("mustang");
      expect(r.vehicle.year).toBe(2008);
    }
  });

  it("medium confidence -> ok with confidence=medium", async () => {
    const body = OK_PAYLOAD();
    body.data.confidence = "medium";
    mockFetchOnce({ status: 200, jsonBody: body });
    const r = await resolveVehicle({ year: 2008, make: "Ford", model: "Mustang" });
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") expect(r.vehicle.confidence).toBe("medium");
  });

  it("low confidence -> low_confidence (no render)", async () => {
    const body = OK_PAYLOAD();
    body.data.confidence = "low";
    mockFetchOnce({ status: 200, jsonBody: body });
    const r = await resolveVehicle({ year: 2008, make: "Ford", model: "Mustang" });
    expect(r.kind).toBe("low_confidence");
  });

  it("404 -> no_match", async () => {
    mockFetchOnce({ status: 404, jsonBody: {} });
    const r = await resolveVehicle({ year: 2008, make: "Ford", model: "Mustang" });
    expect(r.kind).toBe("no_match");
  });

  it("params.year disagrees with input -> no_match", async () => {
    mockFetchOnce({ status: 200, jsonBody: OK_PAYLOAD(2009) });  // asked 2008
    const r = await resolveVehicle({ year: 2008, make: "Ford", model: "Mustang" });
    expect(r.kind).toBe("no_match");
  });
});

describe("fetchRender", () => {
  beforeEach(() => { process.env.CARIMAGE_API_KEY = "test-key-NEVER-LEAK"; });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("200 returns bytes and parses header counts", async () => {
    const buf = new Uint8Array([1, 2, 3, 4]).buffer;
    mockFetchOnce({
      status: 200,
      headers: { "content-type": "image/webp", "X-Vehicle-Images-Used": "5", "X-Vehicle-Images-Included": "100" },
      arrayBuffer: async () => buf,
    });
    const r = await fetchRender({ makeSlug: "ford", modelSlug: "mustang", year: 2008, view: "front-3-4" });
    expect(r.kind).toBe("ok");
    if (r.kind === "ok") {
      expect(r.bytes.length).toBe(4);
      expect(r.contentType).toBe("image/webp");
      expect(r.used).toBe(5);
      expect(r.included).toBe(100);
    }
  });

  it("402 -> quota_exceeded", async () => {
    mockFetchOnce({ status: 402 });
    const r = await fetchRender({ makeSlug: "ford", modelSlug: "mustang", year: 2008, view: "front-3-4" });
    expect(r.kind).toBe("quota_exceeded");
  });

  it("429 -> rate_limited with Retry-After seconds", async () => {
    mockFetchOnce({ status: 429, headers: { "retry-after": "12" } });
    const r = await fetchRender({ makeSlug: "ford", modelSlug: "mustang", year: 2008, view: "front-3-4" });
    expect(r.kind).toBe("rate_limited");
    if (r.kind === "rate_limited") expect(r.retryAfterSec).toBe(12);
  });
});

describe("masked logging", () => {
  beforeEach(() => { process.env.CARIMAGE_API_KEY = "test-key-NEVER-LEAK"; });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it("logs the endpoint path + status only; never leaks the key", async () => {
    mockFetchOnce({ status: 200, jsonBody: OK_PAYLOAD() });
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    await resolveVehicle({ year: 2008, make: "Ford", model: "Mustang" });
    const printed = logSpy.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(printed).toContain("/api/v1/images/resolve");
    expect(printed).not.toContain("test-key-NEVER-LEAK");
    expect(printed).not.toContain("Bearer");
  });
});

describe("fetchRender size", () => {
  beforeEach(() => { process.env.CARIMAGE_API_KEY = "test-key-NEVER-LEAK"; });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  function sentUrl(): URL {
    const f = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    return new URL(String(f.mock.calls[0][0]));
  }

  it("resolution=2k is sent and w is not (carimage lets w override resolution)", async () => {
    mockFetchOnce({ status: 200, headers: { "content-type": "image/webp" } });
    await fetchRender({ makeSlug: "pontiac", modelSlug: "g8", year: 2010, view: "front-3-4", resolution: "2k" });
    const u = sentUrl();
    expect(u.searchParams.get("resolution")).toBe("2k");
    expect(u.searchParams.has("w")).toBe(false);
  });

  it("default stays w=800 with no resolution", async () => {
    mockFetchOnce({ status: 200, headers: { "content-type": "image/webp" } });
    await fetchRender({ makeSlug: "pontiac", modelSlug: "g8", year: 2009, view: "front-3-4" });
    const u = sentUrl();
    expect(u.searchParams.get("w")).toBe("800");
    expect(u.searchParams.has("resolution")).toBe(false);
  });
});
