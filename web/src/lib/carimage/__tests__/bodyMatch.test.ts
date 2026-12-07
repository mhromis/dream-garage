import { describe, expect, it } from "vitest";
import { wagonRenderMismatch } from "../bodyMatch";

describe("wagonRenderMismatch", () => {
  it("wagon on a sedan-first model slug -> mismatch (2003 Passat W8 wagon)", () => {
    expect(wagonRenderMismatch("Wagon", "passat")).toBe(true);
    expect(wagonRenderMismatch("wagon", "3-series")).toBe(true);
  });

  it("wagon on a wagon model slug -> render is fine", () => {
    for (const slug of ["a4-allroad", "passat-wagon", "a6-avant", "golf-alltrack", "v70", "v60-cross-country", "e-class-estate"]) {
      expect(wagonRenderMismatch("Wagon", slug)).toBe(false);
    }
  });

  it("non-wagon or unknown body -> never a mismatch", () => {
    expect(wagonRenderMismatch("Sedan/Saloon", "passat")).toBe(false);
    expect(wagonRenderMismatch("Coupe", "cayman")).toBe(false);
    expect(wagonRenderMismatch(null, "passat")).toBe(false);
    expect(wagonRenderMismatch("", "passat")).toBe(false);
  });
});
