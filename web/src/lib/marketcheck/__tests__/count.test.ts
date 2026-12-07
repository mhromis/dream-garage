import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planCount, countActiveListings } from "../count";

describe("planCount", () => {
  it("emits make, model, year_range, rows=1, start=0", () => {
    const p = planCount({ queryMake: "BMW", queryModel: "3 Series", yearMin: 2019, yearMax: 2026 });
    expect(p.endpoint).toBe("/v2/search/car/active");
    expect(p.params).toEqual({ make: "BMW", model: "3 Series", rows: "1", start: "0", year_range: "2019-2026" });
  });
  it("omits year params when both bounds are null", () => {
    const p = planCount({ queryMake: "HONDA", queryModel: "Civic", yearMin: null, yearMax: null });
    expect(p.params.year_range).toBeUndefined();
    expect(p.params.year).toBeUndefined();
  });
  it("falls back to single-year `year` when only yearMin given", () => {
    const p = planCount({ queryMake: "FORD", queryModel: "GT", yearMin: 2017, yearMax: null });
    expect(p.params.year).toBe("2017");
    expect(p.params.year_range).toBeUndefined();
  });
});

const KEY = "MARKETCHECK_API_KEY";

describe("countActiveListings", () => {
  const originalKey = process.env[KEY];
  const originalFetch = global.fetch;

  beforeEach(() => { process.env[KEY] = "fake-key-for-test"; });
  afterEach(() => {
    if (originalKey === undefined) delete process.env[KEY]; else process.env[KEY] = originalKey;
    global.fetch = originalFetch;
  });

  function stubFetch(response: { status: number; body: unknown } | Error) {
    global.fetch = vi.fn().mockImplementation(async () => {
      if (response instanceof Error) throw response;
      return new Response(JSON.stringify(response.body), {
        status: response.status,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;
  }

  it("num_found > 0 -> status ok, numFound set, asOf from the call date", async () => {
    stubFetch({ status: 200, body: { num_found: 743, listings: [] } });
    const r = await countActiveListings(
      { queryMake: "PONTIAC", queryModel: "G8", yearMin: 2008, yearMax: 2009 },
      new Date("2026-11-16T10:00:00Z"),
    );
    expect(r.status).toBe("ok");
    expect(r.numFound).toBe(743);
    expect(r.httpStatus).toBe(200);
    expect(r.asOf).toBe("2026-11-16");
    expect(r.planned.params.year_range).toBe("2008-2009");
  });

  it("num_found 0 -> status suspect_zero (D45: car came from a live listing)", async () => {
    stubFetch({ status: 200, body: { num_found: 0, listings: [] } });
    const r = await countActiveListings(
      { queryMake: "BMW", queryModel: "3 Series", yearMin: 2019, yearMax: 2026 },
    );
    expect(r.status).toBe("suspect_zero");
    expect(r.numFound).toBe(0);
  });

  it("non-2xx -> status error, numFound null, errorKind http_XXX, insert nothing (caller contract)", async () => {
    stubFetch({ status: 429, body: { message: "rate" } });
    const r = await countActiveListings(
      { queryMake: "BMW", queryModel: "3 Series", yearMin: 2019, yearMax: 2026 },
    );
    expect(r.status).toBe("error");
    expect(r.numFound).toBeNull();
    expect(r.errorKind).toBe("http_429");
  });

  it("network failure -> status error, errorKind is class name", async () => {
    stubFetch(new TypeError("fetch failed"));
    const r = await countActiveListings(
      { queryMake: "BMW", queryModel: "3 Series", yearMin: 2019, yearMax: 2026 },
    );
    expect(r.status).toBe("error");
    expect(r.errorKind).toBe("TypeError");
    expect(r.httpStatus).toBeNull();
  });

  it("body missing num_found -> status error", async () => {
    stubFetch({ status: 200, body: { listings: [] } });
    const r = await countActiveListings(
      { queryMake: "BMW", queryModel: "3 Series", yearMin: 2019, yearMax: 2026 },
    );
    expect(r.status).toBe("error");
    expect(r.errorKind).toBe("body_missing_num_found");
  });
});
