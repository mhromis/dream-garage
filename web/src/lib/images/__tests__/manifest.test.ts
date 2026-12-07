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
