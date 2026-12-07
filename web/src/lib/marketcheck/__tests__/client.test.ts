// Tests the pure pieces of the Marketcheck client: parsing a listing
// into our narrow shape, and picking the best listing when multiple
// come back. No network.

import { describe, expect, it } from "vitest";
import { normalizeListing, pickBestListing, planActive, planHistory } from "../client";

describe("normalizeListing", () => {
  it("parses a typical active-search response", () => {
    const l = normalizeListing({
      vin: "1zvht88s985136623",
      price: "47030",
      miles: 9589,
      first_seen_at_date: "2024-01-02",
      last_seen_at_date: "2026-10-28",
      vdp_url: "https://www.autotrader.com/cars-for-sale/vehicledetails.xhtml?listingId=1",
      dealer: { name: "Blue Oval Motors" },
    }, "1ZVHT88S985136623");
    expect(l.vin).toBe("1ZVHT88S985136623");
    expect(l.price).toBe(47030);
    expect(l.miles).toBe(9589);
    expect(l.firstSeen).toBe("2024-01-02");
    expect(l.lastSeen).toBe("2026-10-28");
    expect(l.sourceHost).toBe("www.autotrader.com");
    expect(l.dealerName).toBe("Blue Oval Motors");
    expect(l.listingUrl).toMatch(/autotrader/);
  });

  it("falls back to Unix seconds fields when date strings are missing", () => {
    const l = normalizeListing({
      vin: "x", price: 1000, miles: 1,
      first_seen_at: 1706832000, last_seen_at: 1730073600,
    }, "VIN");
    expect(l.firstSeen).toBe("2024-02-02");
    expect(l.lastSeen).toBe("2024-10-28");
  });

  it("ignores zero or negative prices and miles", () => {
    const l = normalizeListing({ vin: "x", price: 0, miles: -1 }, "X");
    expect(l.price).toBeNull();
    expect(l.miles).toBeNull();
  });
});

describe("pickBestListing", () => {
  const A = { vin: "A", price: 1, miles: 1, firstSeen: null, lastSeen: "2026-10-01", dealerName: null, listingUrl: "https://a.example/x", sourceHost: "a.example", exteriorColor: null };
  const B = { vin: "A", price: 2, miles: 2, firstSeen: null, lastSeen: "2026-10-28", dealerName: null, listingUrl: "https://b.example/y", sourceHost: "b.example", exteriorColor: null };
  const C = { vin: "A", price: 3, miles: 3, firstSeen: null, lastSeen: "2026-09-01", dealerName: null, listingUrl: "https://autotrader.com/z", sourceHost: "autotrader.com", exteriorColor: null };

  it("prefers the one whose host matches the pasted link", () => {
    const r = pickBestListing([A, B, C], "autotrader.com");
    expect(r?.sourceHost).toBe("autotrader.com");
  });

  it("falls back to most recent last_seen when no host match", () => {
    const r = pickBestListing([A, B, C], "nowhere.example");
    expect(r?.lastSeen).toBe("2026-10-28");
  });

  it("returns null on an empty list", () => {
    expect(pickBestListing([], null)).toBeNull();
  });

  it("matches a host even when the listing host has a www. prefix", () => {
    const withWww = { ...A, sourceHost: "www.truecar.com" };
    const r = pickBestListing([withWww], "truecar.com");
    expect(r?.sourceHost).toBe("www.truecar.com");
  });
});

describe("request plans do not leak the api_key", () => {
  it("active plan has only the expected params (no api_key)", () => {
    const p = planActive("1ZVHT88S985136623");
    expect(p.endpoint).toBe("/v2/search/car/active");
    expect(Object.keys(p.params).sort()).toEqual(["rows", "start", "vins"]);
  });

  it("history plan carries the VIN in the path, no query params", () => {
    const p = planHistory("1ZVHT88S985136623");
    expect(p.endpoint).toBe("/v2/history/car/1ZVHT88S985136623");
    expect(p.params).toEqual({});
  });
});

describe("normalizeListing exterior color", () => {
  it("keeps exterior_color, falls back to base_ext_color, else null", () => {
    expect(normalizeListing({ exterior_color: " Liquid Red Metallic ", base_ext_color: "Red" }, "X").exteriorColor).toBe("Liquid Red Metallic");
    expect(normalizeListing({ base_ext_color: "Silver" }, "X").exteriorColor).toBe("Silver");
    expect(normalizeListing({ exterior_color: "" }, "X").exteriorColor).toBeNull();
  });
});
