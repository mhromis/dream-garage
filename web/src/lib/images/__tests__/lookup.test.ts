// Lookup tests. Purely in-memory; a hand-built manifest covers year
// ranges, trim preference, color preference and alternates.

import { describe, expect, it } from "vitest";
import { pickEntry } from "../lookup";
import type { Manifest } from "../types";

const MANIFEST: Manifest = {
  entries: [
    {
      id: "mustang-s197-2010-2014",
      make: "Ford", model: "Mustang",
      yearStart: 2010, yearEnd: 2014,
      file: "mustang-s197-black.jpg",
      alternates: ["mustang-s197-red.jpg", "mustang-s197-white.jpg"],
      color: "Black",
    },
    {
      id: "mustang-s197-gt500-2010-2014",
      make: "Ford", model: "Mustang",
      yearStart: 2010, yearEnd: 2014,
      trim: "Shelby GT500",
      file: "mustang-gt500-blue.jpg",
      alternates: ["mustang-gt500-black.jpg"],
      color: "Grabber Blue",
    },
    {
      id: "civic-fk8-2017-2021",
      make: "Honda", model: "Civic",
      yearStart: 2017, yearEnd: 2021,
      trim: "Type R",
      file: "civic-fk8-white.jpg",
      color: "Championship White",
    },
    {
      id: "civic-fk-2017-2021",
      make: "Honda", model: "Civic",
      yearStart: 2017, yearEnd: 2021,
      file: "civic-fk-silver.jpg",
    },
  ],
};

describe("pickEntry", () => {
  it("misses when year is outside every range for that model", () => {
    const r = pickEntry({ year: 2005, make: "Ford", model: "Mustang" }, MANIFEST);
    expect(r.kind).toBe("miss");
  });

  it("misses when make/model is unknown", () => {
    const r = pickEntry({ year: 2018, make: "Acme", model: "Phantom" }, MANIFEST);
    expect(r.kind).toBe("miss");
  });

  it("returns a hit when year is inside range", () => {
    const r = pickEntry({ year: 2012, make: "Ford", model: "Mustang" }, MANIFEST);
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") expect(r.entry.id).toBe("mustang-s197-2010-2014");
  });

  it("prefers trim-matched entry (Mustang Shelby GT500 beats base Mustang)", () => {
    const r = pickEntry(
      { year: 2012, make: "Ford", model: "Mustang", trim: "Shelby GT500" },
      MANIFEST,
    );
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") {
      expect(r.entry.id).toBe("mustang-s197-gt500-2010-2014");
      expect(r.trimMatched).toBe(true);
    }
  });

  it("falls back to the trim-less entry when the listing trim does not match", () => {
    // Base V6 Mustang has no entry with that trim -> use the base
    // Mustang entry (no trim required).
    const r = pickEntry(
      { year: 2012, make: "Ford", model: "Mustang", trim: "V6 Premium" },
      MANIFEST,
    );
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") {
      expect(r.entry.id).toBe("mustang-s197-2010-2014");
      expect(r.trimMatched).toBe(false);
    }
  });

  it("Civic Type R hits the trim-specific entry", () => {
    const r = pickEntry(
      { year: 2018, make: "Honda", model: "Civic", trim: "Type R" },
      MANIFEST,
    );
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") expect(r.entry.id).toBe("civic-fk8-2017-2021");
  });

  it("Civic LX (no trim match) falls back to the trim-less Civic entry", () => {
    const r = pickEntry(
      { year: 2018, make: "Honda", model: "Civic", trim: "LX" },
      MANIFEST,
    );
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") expect(r.entry.id).toBe("civic-fk-2017-2021");
  });

  it("prefers an alternate whose filename contains the listing color", () => {
    const r = pickEntry(
      { year: 2012, make: "Ford", model: "Mustang", color: "Red" },
      MANIFEST,
    );
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") {
      expect(r.file).toBe("mustang-s197-red.jpg");
      expect(r.colorMatched).toBe(true);
    }
  });

  it("uses the primary file when the listing color matches the entry color", () => {
    const r = pickEntry(
      { year: 2012, make: "Ford", model: "Mustang", color: "Black" },
      MANIFEST,
    );
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") {
      expect(r.file).toBe("mustang-s197-black.jpg");
      expect(r.colorMatched).toBe(true);
    }
  });

  it("returns primary file when no color match is available", () => {
    const r = pickEntry(
      { year: 2012, make: "Ford", model: "Mustang", color: "Yellow" },
      MANIFEST,
    );
    expect(r.kind).toBe("hit");
    if (r.kind === "hit") {
      expect(r.file).toBe("mustang-s197-black.jpg");
      expect(r.colorMatched).toBe(false);
    }
  });

  it("prefers the tightest year range when multiple entries cover the year", () => {
    const m: Manifest = {
      entries: [
        { id: "wide", make: "X", model: "Y", yearStart: 2000, yearEnd: 2020, file: "wide.jpg" },
        { id: "tight", make: "X", model: "Y", yearStart: 2015, yearEnd: 2016, file: "tight.jpg" },
      ],
    };
    const r = pickEntry({ year: 2015, make: "X", model: "Y" }, m);
    if (r.kind === "hit") expect(r.entry.id).toBe("tight");
  });

  it("miss carries body and color for the silhouette fallback", () => {
    const r = pickEntry(
      { year: 1999, make: "Ford", model: "Mustang", bodyStyle: "Coupe", color: "Red" },
      MANIFEST,
    );
    expect(r).toEqual({ kind: "miss", body: "Coupe", color: "Red" });
  });
});
