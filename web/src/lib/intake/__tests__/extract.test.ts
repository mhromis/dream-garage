// Extract tests. All fixtures live beside this file; no network.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { extractFromHtml, extractFromUrl } from "../extract";
import { classifyBlock } from "../fetch";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURES = path.join(__dirname, "fixtures");
const fx = (name: string) => readFileSync(path.join(FIXTURES, name), "utf8");

describe("extractFromUrl (M1)", () => {
  it("finds a valid VIN in the path", () => {
    const url = "https://www.truecar.com/used-cars-for-sale/listing/1M8GDM9AXKP042788/foo";
    const out = extractFromUrl(url);
    expect(out[0]?.vin).toBe("1M8GDM9AXKP042788");
    expect(out[0]?.valid).toBe(true);
  });

  it("discards VINs that fail the check digit when found in the URL", () => {
    const url = "https://www.example.com/listing/1FA6P8CF9N5510199";
    const out = extractFromUrl(url);
    expect(out).toEqual([]);
  });

  it("returns nothing on a URL with no VIN", () => {
    expect(extractFromUrl("https://www.cars.com/vehicledetail/123/")).toEqual([]);
  });
});

describe("extractFromHtml (M2)", () => {
  it("parses JSON-LD with string price and QuantitativeValue mileage", () => {
    const html = fx("truecar-sample.html");
    const r = extractFromHtml("https://www.truecar.com/x", html);
    expect(r.vin).toBe("1M8GDM9AXKP042788");
    expect(r.vinValidated).toBe(true);
    expect(r.price).toBe("12500");
    expect(r.priceRaw).toBe("$12,500");
    expect(r.miles).toBe("48215");
    expect(r.color).toBe("Mystic Green");
    expect(r.title).toContain("Honda Fit");
    expect(r.sources.jsonld).toBe(true);
  });

  it("falls back to OpenGraph + og:url VIN when there is no JSON-LD", () => {
    const html = fx("autotrader-og.html");
    const r = extractFromHtml("https://www.autotrader.com/x", html);
    expect(r.vin).toBe("1FA6P8CF5N5510199");
    expect(r.title).toContain("Jeep Wrangler");
    expect(r.sources.opengraph).toBe(true);
    expect(r.sources.jsonld).toBe(false);
  });

  it("parses __NEXT_DATA__ labeled VIN + string price", () => {
    const html = fx("cars-com-nextdata.html");
    const r = extractFromHtml("https://www.cars.com/x", html);
    expect(r.vin).toBe("JHMAP214X6S812768");
    expect(r.vinValidated).toBe(true);
    expect(r.price).toBe("18995");
    expect(r.priceRaw).toBe("$18,995");
    expect(r.miles).toBe("41203");
    expect(r.color).toBe("Silver");
    expect(r.sources.nextdata).toBe(true);
  });

  it("handles @type as an array and currency-formatted price string", () => {
    const html = fx("dealer-jsonld.html");
    const r = extractFromHtml("https://www.exampleimports.com/x", html);
    expect(r.vin).toBe("JTHBF1D26F5612416");
    expect(r.price).toBe("54900");
    expect(r.priceRaw).toBe("$54,900");
    expect(r.miles).toBe("32410");
    expect(r.color).toBe("Alpine White");
  });

  it("prefers the main-entity VIN when multiple Vehicle entities are present", () => {
    const html = fx("jsonld-main-entity.html");
    const r = extractFromHtml("https://example.com/x", html);
    expect(r.vin).toBe("1M8GDM9AXKP042788");
    expect(r.vinAmbiguous).toBe(true);
  });

  it("keeps a labeled VIN that fails the check digit, marks it unvalidated", () => {
    const html = fx("unvalidated-labeled-vin.html");
    const r = extractFromHtml("https://example.com/x", html);
    expect(r.vin).toBe("1FA6P8CF9N5510199");
    expect(r.vinValidated).toBe(false);
  });

  it("recovers VIN + fields from an inline JSON blob outside JSON-LD and __NEXT_DATA__ (CarMax shape)", () => {
    const html = fx("carmax-inline-json.html");
    const r = extractFromHtml("https://www.carmax.com/car/10000001", html);
    expect(r.vin).toBe("SHHFK8G7XJU807925");
    expect(r.vinValidated).toBe(true);
    expect(r.price).toBe("30998");
    expect(r.miles).toBe("96214");
    expect(r.color).toBe("White");
    expect(r.title).toContain("Honda Civic");
  });

  it("ignores a VIN that appears only in free page text (no labeled field, no URL)", () => {
    const html = fx("free-text-vin-only.html");
    const r = extractFromHtml("https://example.com/no-vin-in-url", html);
    expect(r.vin).toBe("");
  });

  it("does not pull VINs from a DataDome challenge body (false-positive regression)", () => {
    const html = fx("datadome-challenge.html");
    const r = extractFromHtml("https://www.cargurus.com/details/400000001", html);
    expect(r.vin).toBe("");
    expect(r.vinCandidates.length).toBe(0);
  });

  it("does not pull VINs from a Cloudflare 'Just a moment' body", () => {
    const html = fx("cf-just-a-moment.html");
    const r = extractFromHtml("https://www.cars.com/vehicledetail/some-id/", html);
    expect(r.vin).toBe("");
    expect(r.vinCandidates.length).toBe(0);
  });
});

describe("classifyBlock", () => {
  it("hard-blocks on 403 and 429 regardless of body", () => {
    expect(classifyBlock(403, "", false)).toEqual({ blocked: true, suspectedBlock: false });
    expect(classifyBlock(429, "some content", true)).toEqual({ blocked: true, suspectedBlock: false });
  });

  it("hard-blocks on a challenge page with no data", () => {
    const html = fx("blocked-cargurus.html");
    expect(classifyBlock(200, html, false)).toEqual({ blocked: true, suspectedBlock: false });
  });

  it("hard-blocks an Akamai block page served as 200", () => {
    const html = fx("blocked-akamai.html");
    expect(classifyBlock(200, html, false)).toEqual({ blocked: true, suspectedBlock: false });
  });

  it("marks suspected (not blocked) when challenge markers appear but data was extracted", () => {
    const html = fx("blocked-cargurus.html");
    expect(classifyBlock(200, html, true)).toEqual({ blocked: false, suspectedBlock: true });
  });

  it("no signal when there are no markers and 200 OK", () => {
    expect(classifyBlock(200, "<html><body>nothing special</body></html>", true))
      .toEqual({ blocked: false, suspectedBlock: false });
  });
});
