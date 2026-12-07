// PUT /api/garage: on a scoring failure, must return 500 with
// ok:false and MUST NOT silently null out the on-disk breakdown
// (that flipped the header to "no challenge yet" in production).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/garage/persist", () => ({
  readGarage: vi.fn(),
  writeGarage: vi.fn(),
  validateGarageState: vi.fn(),
}));
vi.mock("@/lib/garage/scoreGarage", () => ({
  orchestrateGarageScore: vi.fn(),
  loadPromptConfig: vi.fn(() => ({})),
}));
vi.mock("@/lib/catalog/supabase", () => ({ supabaseCatalogStore: {} }));

import { PUT } from "../route";
import { writeGarage, validateGarageState } from "@/lib/garage/persist";
import { orchestrateGarageScore } from "@/lib/garage/scoreGarage";

const mWrite = writeGarage as unknown as ReturnType<typeof vi.fn>;
const mValidate = validateGarageState as unknown as ReturnType<typeof vi.fn>;
const mOrch = orchestrateGarageScore as unknown as ReturnType<typeof vi.fn>;

function putReq(body: unknown): Request {
  return new Request("http://localhost/api/garage", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("PUT /api/garage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it("scoring throws: returns 500 with scoring_error; does NOT write a null breakdown to disk", async () => {
    const state = {
      slots: [null, null, null],
      challenge: { id: "c", prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: { garage_total: 42 }, // whatever was there before
    };
    mValidate.mockReturnValue({ ok: true, state });
    mOrch.mockRejectedValueOnce(new Error("orchestrator_boom"));

    const res = await PUT(putReq(state));
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.scoring_error).toBe("orchestrator_boom");
    // Critical: no write happened, so whatever was on disk stays.
    expect(mWrite).not.toHaveBeenCalled();
  });

  it("scoring succeeds: returns 200 with the new breakdown and writes state", async () => {
    const state = {
      slots: [null, null, null],
      challenge: { id: "c", prompt_id: "sleeper-agents", scoring_version: "v1", opens_at: "2026-11-16" },
      breakdown: null,
    };
    const fresh = { garage_total: 73.5 };
    mValidate.mockReturnValue({ ok: true, state });
    mOrch.mockResolvedValueOnce(fresh);
    mWrite.mockResolvedValueOnce(undefined);

    const res = await PUT(putReq(state));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.breakdown).toEqual(fresh);
    expect(mWrite).toHaveBeenCalledTimes(1);
  });
});
