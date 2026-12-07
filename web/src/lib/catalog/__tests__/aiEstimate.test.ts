// Prompt-building tests for aiEstimate (D57). No live calls.
import { describe, expect, it } from "vitest";
import { buildPrompt } from "../aiEstimate";

describe("aiEstimate buildPrompt (D57)", () => {
  it("no engine_hint: prompt mentions year/make/model/trim and asks for the JSON fields", () => {
    const p = buildPrompt({ year: 2008, make: "PONTIAC", model: "G8", trim: "Base" });
    expect(p).toContain("2008 PONTIAC G8 Base");
    expect(p).not.toContain("EPA fueleconomy.gov");  // no hint block
    // JSON contract still carries trim_for_engine (optional, null OK).
    expect(p).toContain(`"trim_for_engine"`);
  });

  it("confident engine_hint: prompt presents the engine as fact, asks for THIS engine's hp and trim", () => {
    const p = buildPrompt({
      year: 2008, make: "PONTIAC", model: "G8", trim: "Base",
      engine_hint: { cylinders: 8, displacementL: 6.0, transmission_code: "A6", confidence: "confident" },
    });
    expect(p).toContain("6.0L 8-cylinder");
    expect(p).toContain("A6");
    expect(p).toContain("THIS engine");
    expect(p).toContain("trim_for_engine");
    // Confident wording: not "likely".
    expect(p).not.toMatch(/likely has/);
  });

  it("'likely' engine_hint: soft wording; does NOT tell the model to trust EPA over vPIC", () => {
    const p = buildPrompt({
      year: 2008, make: "PONTIAC", model: "G8", trim: "Base",
      engine_hint: { cylinders: 8, displacementL: 6.0, transmission_code: "A6", confidence: "likely" },
      vpic_engine: { cylinders: 8, displacementL: 4.6, engineModel: "LD8" },
    });
    expect(p).toContain("likely has");
    expect(p).toContain("LD8");
    // On "likely" we don't instruct the model to trust EPA over vPIC.
    expect(p).not.toMatch(/trust the EPA engine/);
  });

  it("confident engine_hint + vpic_engine that disagree: instructs the model to trust EPA", () => {
    const p = buildPrompt({
      year: 2008, make: "PONTIAC", model: "G8", trim: "Base",
      engine_hint: { cylinders: 8, displacementL: 6.0, transmission_code: "A6", confidence: "confident" },
      vpic_engine: { cylinders: 8, displacementL: 4.6, engineModel: "LD8" },
    });
    expect(p).toContain("6.0L 8-cylinder");
    expect(p).toContain("4.6L 8-cylinder");
    expect(p).toMatch(/trust the EPA engine/);
  });
});
