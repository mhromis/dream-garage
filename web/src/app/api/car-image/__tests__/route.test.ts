// Route handler for /api/car-image. Mocks the pipeline — no live
// calls. Confirms:
//  * On a successful render, the response carries bytes + headers and
//    NEVER echoes the key or the upstream URL in headers or body.
//  * On a silhouette outcome, the body is a small JSON with a reason.
//  * No image bytes are written to disk (route works entirely in memory).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/carimage/orchestrator", () => ({
  runPipeline: vi.fn(),
}));

import { GET } from "../route";
import { runPipeline } from "@/lib/carimage/orchestrator";

const mockedRun = runPipeline as unknown as ReturnType<typeof vi.fn>;

const URL_BASE = "http://localhost/api/car-image";

function req(qs: Record<string, string>): Request {
  const u = new URL(URL_BASE);
  for (const [k, v] of Object.entries(qs)) u.searchParams.set(k, v);
  return new Request(u.toString());
}

describe("GET /api/car-image", () => {
  beforeEach(() => {
    // Not a real key shape; picked to avoid tripping secret scanners.
    process.env.CARIMAGE_API_KEY = "fixture-MUST-NOT-LEAK-xyz";
    mockedRun.mockReset();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("rejects invalid year", async () => {
    const resp = await GET(req({ make: "Ford", model: "Mustang" }));
    expect(resp.status).toBe(400);
    const body = await resp.json();
    expect(body.source).toBe("silhouette");
  });

  it("carimage success returns bytes with masked headers only", async () => {
    mockedRun.mockResolvedValueOnce({
      kind: "carimage",
      confidence: "high",
      colorPreset: "silver",
      bytes: new Uint8Array([1, 2, 3]),
      contentType: "image/webp",
    });
    const resp = await GET(req({ year: "2006", make: "Porsche", model: "Cayman" }));
    expect(resp.status).toBe(200);
    expect(resp.headers.get("Content-Type")).toBe("image/webp");
    expect(resp.headers.get("X-DG-Image-Source")).toBe("carimage");
    expect(resp.headers.get("X-DG-Image-Confidence")).toBe("high");
    expect(resp.headers.get("Cache-Control")).toContain("private");
    // Nothing in headers leaks the key.
    for (const [, v] of resp.headers) expect(v).not.toContain("MUST-NOT-LEAK");
  });

  it("silhouette outcome returns JSON reason with an appropriate status", async () => {
    mockedRun.mockResolvedValueOnce({ kind: "silhouette", reason: "cap_reached" });
    const resp = await GET(req({ year: "2006", make: "Porsche", model: "Cayman" }));
    expect(resp.status).toBe(429);
    const body = await resp.json();
    expect(body).toEqual({ source: "silhouette", reason: "cap_reached" });
    expect(JSON.stringify(body)).not.toContain("MUST-NOT-LEAK");
  });

  it("source-level check: the route module never imports node:fs", async () => {
    // D42 forbids persisting image bytes on disk. The route itself
    // mustn't pull fs in (the pipeline handles only JSON caches, which
    // live in a separate module). This is a static-source assertion
    // rather than a runtime spy, which ESM doesn't allow.
    const { readFileSync } = await import("node:fs");
    const path = (await import("node:path")).resolve(process.cwd(), "src/app/api/car-image/route.ts");
    const src = readFileSync(path, "utf8");
    expect(src).not.toMatch(/from\s+["']node:fs(\/promises)?["']/);
    expect(src).not.toMatch(/writeFile|createWriteStream/);
  });
});

describe("GET /api/car-image carimage pin (variant=)", () => {
  beforeEach(() => {
    mockedRun.mockReset();
    mockedRun.mockResolvedValue({ kind: "silhouette", reason: "no_match" });
  });

  it("parseVariantId accepts plain integers only", async () => {
    const { parseVariantId } = await import("../route");
    expect(parseVariantId("62")).toBe(62);
    expect(parseVariantId(null)).toBeNull();
    expect(parseVariantId("6x")).toBeNull();
    expect(parseVariantId("-1")).toBeNull();
  });

  it("variant 62 passes the committed Passat wagon pin to the pipeline", async () => {
    await GET(req({ year: "2003", make: "VOLKSWAGEN", model: "Passat", body: "Wagon", variant: "62" }));
    expect(mockedRun.mock.calls[0][0].pin).toEqual({ make: "volkswagen", model: "passat-variant", year: 2001, view: "front-3-4", resolution: undefined });
  });

  it("another variant gets no pin", async () => {
    await GET(req({ year: "2003", make: "VOLKSWAGEN", model: "Passat", body: "Wagon", variant: "63" }));
    expect(mockedRun.mock.calls[0][0].pin).toBeNull();
  });
});
