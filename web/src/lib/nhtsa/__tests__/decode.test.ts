// Decode tests. normalizeDecode is pure, so no HTTP.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { normalizeDecode, type VpicDecodeResponse } from "../decode";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const fx = (name: string): VpicDecodeResponse =>
  JSON.parse(readFileSync(path.join(__dirname, "fixtures", name), "utf8"));

describe("normalizeDecode", () => {
  it("pulls make/model/year from a vPIC response", () => {
    const r = fx("decode-1m8gdm9axkp042788.json");
    const d = normalizeDecode("1M8GDM9AXKP042788", r);
    expect(d.vin).toBe("1M8GDM9AXKP042788");
    expect(d.make).toBe("FREIGHTLINER");
    expect(d.model).toBe("FL70");
    expect(d.year).toBe(1989);
    expect(d.bodyStyle).toContain("Truck");
    expect(d.errorCode).toBe("0");
  });

  it("populates spec fields and keeps trim preferred over series", () => {
    const r = fx("decode-civic-type-r.json");
    const d = normalizeDecode("XXX", r);
    expect(d.make).toBe("HONDA");
    expect(d.model).toBe("Civic");
    expect(d.year).toBe(2018);
    expect(d.trim).toBe("Type R");
    expect(d.horsepower).toBe(306);
    expect(d.displacementL).toBe(2.0);
    expect(d.cylinders).toBe(4);
    expect(d.transmission).toMatch(/Manual/i);
    expect(d.drivetrain).toMatch(/FWD/i);
  });

  it("leaves numeric fields null when strings are empty", () => {
    const r = fx("decode-1m8gdm9axkp042788.json");
    const d = normalizeDecode("1M8GDM9AXKP042788", r);
    expect(d.horsepower).toBeNull();
    expect(d.displacementL).toBeNull();
    expect(d.cylinders).toBeNull();
  });
});
