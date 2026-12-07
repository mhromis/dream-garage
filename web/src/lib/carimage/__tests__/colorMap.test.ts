// Color mapping: listing color string -> carimage.dev preset name.

import { describe, expect, it } from "vitest";
import { mapColorToPreset } from "../colorMap";

const PRESETS = [
  "white", "black", "silver", "gray", "dark gray", "red", "dark red",
  "blue", "dark blue", "green", "yellow", "orange", "brown", "gold", "purple",
];

describe("mapColorToPreset", () => {
  it("matches exact preset names, case-insensitive", () => {
    expect(mapColorToPreset("White", PRESETS)).toEqual({ preset: "white", matchedBy: "exact" });
    expect(mapColorToPreset("BLACK", PRESETS)).toEqual({ preset: "black", matchedBy: "exact" });
  });

  it("maps a wordy listing to the embedded preset (prefers the most specific)", () => {
    // "metallic" is stripped by normalization, leaving "dark gray" which is an exact preset.
    expect(mapColorToPreset("Dark Gray Metallic", PRESETS)).toEqual({
      preset: "dark gray", matchedBy: "exact",
    });
    expect(mapColorToPreset("Championship White", PRESETS)).toEqual({
      preset: "white", matchedBy: "preset_in_listing",
    });
    expect(mapColorToPreset("Alpine Blue Pearl", PRESETS)).toEqual({
      preset: "blue", matchedBy: "preset_in_listing",
    });
  });

  it("falls back to listing_in_preset when the listing is a single preset word", () => {
    const narrow = ["dark red"];
    expect(mapColorToPreset("red", narrow)).toEqual({
      preset: "dark red", matchedBy: "listing_in_preset",
    });
  });

  it("returns null when there is no match", () => {
    expect(mapColorToPreset("Chartreuse", PRESETS)).toEqual({ preset: null, matchedBy: "none" });
    expect(mapColorToPreset("", PRESETS)).toEqual({ preset: null, matchedBy: "none" });
    expect(mapColorToPreset(null, PRESETS)).toEqual({ preset: null, matchedBy: "none" });
  });

  it("returns null when presets is empty", () => {
    expect(mapColorToPreset("White", [])).toEqual({ preset: null, matchedBy: "none" });
  });
});
