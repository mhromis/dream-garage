// Link intake against a bot-check page served as HTTP 200. The pipeline
// must report "site_blocked" (UI: "This site blocks us.") rather than
// "no_vin_on_page". Offline: fetch is stubbed with the hand-written
// Akamai fixture and the 24h listing-page cache is bypassed.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../../http/cachedFetch", () => ({
  TTL_24H_SEC: 24 * 3600,
  cachedJson: <T>(opts: { fetchFn: () => Promise<T> }) => opts.fetchFn(),
}));

import { runIntake } from "../intake";

const here = path.dirname(fileURLToPath(import.meta.url));
const AKAMAI = readFileSync(
  path.join(here, "../../intake/__tests__/fixtures/blocked-akamai.html"), "utf8");

afterEach(() => vi.unstubAllGlobals());

describe("runIntake on a 200 bot-check page", () => {
  it("returns site_blocked, not no_vin_on_page", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      new Response(AKAMAI, { status: 200, headers: { "content-type": "text/html" } }));
    vi.stubGlobal("fetch", fetchImpl);

    const r = await runIntake({ input: "https://www.autotrader.com/cars-for-sale/vehicle/700000004" });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(r.errors).toEqual(["site_blocked"]);
    expect(r.needsVin).toBe(true);
  });
});
