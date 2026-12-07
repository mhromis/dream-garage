// Redirect resolution + policy tests. Uses an injected fetch; no network.

import { describe, expect, it, vi } from "vitest";
import { fetchWithRedirects } from "../fetch";
import { runLink } from "..";

function makeResp(status: number, body: string, headers: Record<string, string> = {}): Response {
  return new Response(body, { status, headers: { "content-type": "text/html", ...headers } });
}

describe("fetchWithRedirects", () => {
  it("follows a 301 chain to the final URL and counts hops", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(makeResp(301, "", { location: "https://example.com/step2" }))
      .mockResolvedValueOnce(makeResp(302, "", { location: "https://example.com/final" }))
      .mockResolvedValueOnce(makeResp(200, "<html>done</html>"));

    const out = await fetchWithRedirects("https://example.com/start", { fetchImpl });
    expect(out.finalUrl).toBe("https://example.com/final");
    expect(out.redirectHops).toBe(2);
    expect(out.status).toBe(200);
    expect(out.html).toContain("done");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("stops at the maximum hop count", async () => {
    const fetchImpl = vi.fn().mockImplementation(async (url: string) =>
      makeResp(301, "", { location: `${url}/next` })
    );
    const out = await fetchWithRedirects("https://example.com/", { fetchImpl, maxHops: 2 });
    expect(out.errors).toContain("too_many_redirects");
    expect(out.redirectHops).toBe(2);
  });

  it("refuses to fetch a Facebook URL as the input and never calls fetch", async () => {
    const fetchImpl = vi.fn();
    const out = await fetchWithRedirects("https://www.facebook.com/marketplace/item/123", { fetchImpl });
    expect(out.manualOnly).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses to follow a redirect that targets Craigslist", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(makeResp(302, "", { location: "https://sfbay.craigslist.org/cto/123.html" }));
    const out = await fetchWithRedirects("https://short.link/abc", { fetchImpl });
    expect(out.manualOnly).toBe(true);
    expect(out.finalUrl).toBe("https://short.link/abc");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("sends the honest User-Agent header", async () => {
    let seenUa = "";
    const fetchImpl = vi.fn().mockImplementation(async (_url: string, init: RequestInit) => {
      const h = new Headers(init.headers);
      seenUa = h.get("user-agent") ?? "";
      return makeResp(200, "<html>ok</html>");
    });
    await fetchWithRedirects("https://example.com/", { fetchImpl });
    expect(seenUa).toBe("DreamGarage/0.1 (personal project)");
  });
});

describe("runLink dry-run", () => {
  it("does zero network calls in dry-run mode", async () => {
    const fetchImpl = vi.fn();
    // runLink doesn't accept fetchImpl, but dry-run must not touch the
    // global fetch at all. Replace it to verify.
    const origFetch = globalThis.fetch;
    globalThis.fetch = fetchImpl as unknown as typeof fetch;
    try {
      const r = await runLink("https://www.truecar.com/listing/1M8GDM9AXKP042788/", { dryRun: true });
      expect(fetchImpl).not.toHaveBeenCalled();
      expect(r.method).toBe("M1_url");
      expect(r.vin).toBe("1M8GDM9AXKP042788");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it("short-circuits a Facebook URL as manual_only", async () => {
    const r = await runLink("https://www.facebook.com/marketplace/item/123", { dryRun: true });
    expect(r.manualOnly).toBe(true);
    expect(r.blocked).toBe(true);
  });
});
