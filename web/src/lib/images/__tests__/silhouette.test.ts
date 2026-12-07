// Silhouette fallback tests: normalization of NHTSA body strings,
// color mapping, and the data-URI shape used by the Card.

import { describe, expect, it } from "vitest";
import {
  colorFor,
  normalizeBodyKey,
  svgSilhouetteDataUri,
  svgSilhouetteFor,
} from "../silhouette";

describe("normalizeBodyKey", () => {
  it("maps the exact vPIC BodyClass strings to our keys", () => {
    expect(normalizeBodyKey("Sport Utility Vehicle (SUV)/Multi-Purpose Vehicle (MPV)")).toBe("suv");
    expect(normalizeBodyKey("Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]")).toBe("suv");
    expect(normalizeBodyKey("Sedan/Saloon")).toBe("sedan");
    expect(normalizeBodyKey("Coupe")).toBe("coupe");
    expect(normalizeBodyKey("Convertible/Cabriolet")).toBe("roadster");
    expect(normalizeBodyKey("Hatchback/Liftback/Notchback")).toBe("hatchback");
    expect(normalizeBodyKey("Crossover Utility Vehicle (CUV)")).toBe("suv");
    expect(normalizeBodyKey("Pickup")).toBe("truck");
    expect(normalizeBodyKey("Minivan")).toBe("van");
    expect(normalizeBodyKey("Wagon")).toBe("wagon");
  });

  it("falls back to sedan when unknown or empty (D41: no 'other' silhouette)", () => {
    expect(normalizeBodyKey("Hovercraft")).toBe("sedan");
    expect(normalizeBodyKey("")).toBe("sedan");
    expect(normalizeBodyKey(null)).toBe("sedan");
    expect(normalizeBodyKey(undefined)).toBe("sedan");
  });
});

describe("colorFor", () => {
  it("maps common color names", () => {
    expect(colorFor("Black")).toBe("#111827");
    expect(colorFor("red")).toBe("#dc2626");
    expect(colorFor("Championship White")).toBe("#f5f5f5");
  });

  it("falls back by substring match", () => {
    expect(colorFor("Deep Ocean Blue")).toBe("#2563eb");
    expect(colorFor("Midnight Black Metallic")).toBe("#111827");
  });

  it("returns a default gray for unknown colors or empty input", () => {
    expect(colorFor(null)).toBe("#d1d5db");
    expect(colorFor("")).toBe("#d1d5db");
    expect(colorFor("Chartreuse")).toBe("#d1d5db");
  });
});

describe("svgSilhouetteFor", () => {
  it("produces a valid SVG with the given color baked in", () => {
    const svg = svgSilhouetteFor({ body: "Coupe", color: "Red" });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain(`fill="#dc2626"`);
    expect(svg).toContain(`viewBox="0 0 400 140"`);
    expect(svg).toContain(`width="400"`);
    expect(svg).toContain(`height="140"`);
  });

  it("different bodies produce different path data", () => {
    const sedan = svgSilhouetteFor({ body: "Sedan", color: "Blue" });
    const truck = svgSilhouetteFor({ body: "Pickup", color: "Blue" });
    expect(sedan).not.toBe(truck);
  });

  it("data URI is percent-encoded and begins with the right mime", () => {
    const uri = svgSilhouetteDataUri({ body: "SUV", color: "Silver" });
    expect(uri.startsWith("data:image/svg+xml;utf8,")).toBe(true);
    // Quote should be percent-encoded.
    expect(uri).toContain("%22");
  });
});
