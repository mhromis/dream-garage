// VIN format + ISO 3779 check-digit tests. Known-good VINs are made-up
// VINs with valid check digits (real model patterns, invented serials) and
// well-known public examples. Known-bad VINs include a tweaked check digit.

import { describe, expect, it } from "vitest";
import {
  findVinsInString,
  isVinFormat,
  validateVinCheckDigit,
} from "../vin";

const GOOD_VINS = [
  "11111111111111111", // Classic all-ones test VIN, check digit "1".
  "1M8GDM9AXKP042788", // NHTSA worked example VIN, check digit X.
  "1FA6P8CF5N5510199", // Made-up VIN.
  "JHMAP214X6S812768", // Made-up VIN (check digit X).
  "JTHBF1D26F5612416", // Made-up VIN.
];

const BAD_VINS = [
  "1M8GDM9A0KP042788", // Flipped check digit from 'X' -> '0'.
  "11111111111111112", // Classic test VIN with wrong check digit.
  "1FA6P8CF9N5510199", // Made-up VIN with check digit flipped.
];

describe("isVinFormat", () => {
  it("accepts well-formed VINs", () => {
    for (const v of GOOD_VINS) expect(isVinFormat(v)).toBe(true);
  });

  it("rejects forbidden letters", () => {
    expect(isVinFormat("I2345678901234567")).toBe(false);
    expect(isVinFormat("O2345678901234567")).toBe(false);
    expect(isVinFormat("Q2345678901234567")).toBe(false);
  });

  it("rejects wrong length", () => {
    expect(isVinFormat("1234567890")).toBe(false);
    expect(isVinFormat("12345678901234567890")).toBe(false);
  });

  it("rejects lowercase", () => {
    expect(isVinFormat("1m8gdm9axkp042788")).toBe(false);
  });
});

describe("validateVinCheckDigit", () => {
  it("passes known-good VINs", () => {
    for (const v of GOOD_VINS) {
      expect(validateVinCheckDigit(v), v).toBe(true);
    }
  });

  it("rejects VINs with the wrong check digit", () => {
    for (const v of BAD_VINS) {
      expect(validateVinCheckDigit(v), v).toBe(false);
    }
  });

  it("handles the X check digit (10)", () => {
    // The NHTSA example 1M8GDM9AXKP042788 has 'X' at position 9.
    expect("1M8GDM9AXKP042788"[8]).toBe("X");
    expect(validateVinCheckDigit("1M8GDM9AXKP042788")).toBe(true);
  });
});

describe("findVinsInString", () => {
  it("finds a VIN embedded in a URL path", () => {
    const url = "https://www.truecar.com/used-cars-for-sale/listing/1M8GDM9AXKP042788/foo";
    const res = findVinsInString(url);
    expect(res.valid).toContain("1M8GDM9AXKP042788");
  });

  it("separates valid from format-only matches", () => {
    const text = "see 1M8GDM9AXKP042788 and 1M8GDM9A0KP042788";
    const res = findVinsInString(text);
    expect(res.valid).toContain("1M8GDM9AXKP042788");
    expect(res.invalid).toContain("1M8GDM9A0KP042788");
  });

  it("dedupes repeated matches", () => {
    const text = "1M8GDM9AXKP042788 1M8GDM9AXKP042788";
    const res = findVinsInString(text);
    expect(res.valid).toEqual(["1M8GDM9AXKP042788"]);
  });

  it("returns nothing when no 17-char run exists", () => {
    const res = findVinsInString("plain text with no vin");
    expect(res.valid).toEqual([]);
    expect(res.invalid).toEqual([]);
  });
});
