// Shape validation for the manifest file.

import { describe, expect, it } from "vitest";
import { validateManifest } from "../manifest";

describe("validateManifest", () => {
  it("accepts an empty manifest", () => {
    expect(validateManifest({ entries: [] })).toEqual({ ok: true, manifest: { entries: [] } });
  });

  it("accepts a well-formed entry", () => {
    const m = {
      entries: [{
        id: "a", make: "X", model: "Y", yearStart: 2000, yearEnd: 2001,
        file: "a.jpg", alternates: ["b.jpg"],
      }],
    };
    expect(validateManifest(m).ok).toBe(true);
  });

  it("rejects entries missing required fields", () => {
    expect(validateManifest({ entries: [{ make: "X" }] }).ok).toBe(false);
    expect(validateManifest({ entries: [{ id: "a", make: "X", model: "Y", yearStart: 2000 }] }).ok).toBe(false);
  });

  it("rejects an entry with yearEnd < yearStart", () => {
    expect(validateManifest({ entries: [{
      id: "a", make: "X", model: "Y", yearStart: 2010, yearEnd: 2000, file: "x.jpg",
    }] }).ok).toBe(false);
  });

  it("rejects a non-string alternate", () => {
    expect(validateManifest({ entries: [{
      id: "a", make: "X", model: "Y", yearStart: 2000, yearEnd: 2001, file: "x.jpg",
      alternates: [1, 2],
    }] }).ok).toBe(false);
  });

  it("rejects a non-object top level", () => {
    expect(validateManifest(null).ok).toBe(false);
    expect(validateManifest([]).ok).toBe(false);
    expect(validateManifest({}).ok).toBe(false);
  });
});

describe("carimagePins", () => {
  const PIN = {
    id: "vw-passat-w8-4motion-wagon-2003-v62", variantId: 62,
    make: "volkswagen", model: "passat-variant", year: 2001, view: "front-3-4",
    note: "nearest available year, same B5.5 generation, wagon body",
  };

  it("validates a pin and finds it by variant id only", async () => {
    const { findCarimagePin } = await import("../manifest");
    const v = validateManifest({ entries: [], carimagePins: [PIN] });
    expect(v.ok).toBe(true);
    const m = (v as { manifest: import("../types").Manifest }).manifest;
    expect(findCarimagePin(m, 62)).toEqual(PIN);
    expect(findCarimagePin(m, 63)).toBeNull();
    expect(findCarimagePin(m, null)).toBeNull();
  });

  it("rejects a pin without a note or variant id", () => {
    expect(validateManifest({ entries: [], carimagePins: [{ ...PIN, note: "" }] }).ok).toBe(false);
    expect(validateManifest({ entries: [], carimagePins: [{ ...PIN, variantId: "62" }] }).ok).toBe(false);
  });

  it("upsertEntry keeps the pins", async () => {
    const { upsertEntry } = await import("../manifest");
    const m = upsertEntry({ entries: [], carimagePins: [PIN] }, {
      id: "x", make: "A", model: "B", yearStart: 2000, yearEnd: 2001, file: "x.jpg",
    });
    expect(m.carimagePins).toEqual([PIN]);
  });

  it("the committed manifest carries the Passat W8 wagon pin for variant 62", async () => {
    const { findCarimagePin } = await import("../manifest");
    const raw = (await import("../../../../../data/car-art/manifest.json")).default;
    const v = validateManifest(raw);
    expect(v.ok).toBe(true);
    const pin = findCarimagePin((v as { manifest: import("../types").Manifest }).manifest, 62);
    expect(pin).toMatchObject({ make: "volkswagen", model: "passat-variant", year: 2001 });
  });
});

describe("G8 GXP pin", () => {
  it("the committed manifest pins variant 58 to pontiac g8 2010 at 2k", async () => {
    const { findCarimagePin } = await import("../manifest");
    const raw = (await import("../../../../../data/car-art/manifest.json")).default;
    const v = validateManifest(raw);
    expect(v.ok).toBe(true);
    const pin = findCarimagePin((v as { manifest: import("../types").Manifest }).manifest, 58);
    expect(pin).toMatchObject({ make: "pontiac", model: "g8", year: 2010, view: "front-3-4", resolution: "2k" });
  });
  it("rejects an unknown resolution", () => {
    expect(validateManifest({ entries: [], carimagePins: [{
      id: "x", variantId: 1, make: "a", model: "b", year: 2000, note: "n", resolution: "8k",
    }] }).ok).toBe(false);
  });
});
