import { describe, expect, it } from "vitest";
import { reasonLabel, KNOWN_REASON_PREFIXES } from "../reasons";

// Every representative code scoreCar and scoreGarageCore actually
// emit, including the suffixed shapes. If scoring starts emitting a
// new code, add it here and give it a label.
const SAMPLES: Record<string, (label: string) => void> = {
  "not_in_catalog": (l) => expect(l).toBe("Not in catalog yet"),
  "body_not_in_set:sedan": (l) => expect(l).toBe("Wrong body type (sedan)"),
  "body_not_in_set:null": (l) => expect(l).toBe("Body unknown"),
  "missing_core:power_to_weight": (l) => expect(l).toBe("Missing required data: power_to_weight"),
  "slots_not_filled": (l) => expect(l).toBe("Garage not full"),
  "car_ineligible": (l) => expect(l).toBe("At least one car is ineligible"),
  "over_budget:2330": (l) => expect(l).toBe("Over budget by $2,330"),
  "over_budget:0": (l) => expect(l).toBe("Over budget by $0"),
  "synergy:same_generation:1": (l) => expect(l).toBe("Two cars share a generation (gen 1)"),
  "synergy:slots_not_filled": (l) => expect(l).toBe("Garage not full"),
  "synergy:generation_id_missing": (l) => expect(l).toBe("A car has no catalog match"),
};

describe("reasonLabel", () => {
  for (const [code, assertion] of Object.entries(SAMPLES)) {
    it(`labels ${code}`, () => {
      const l = reasonLabel(code);
      expect(l).toBeTruthy();
      expect(l).not.toBe(code);
      assertion(l);
    });
  }

  it("null / undefined / empty -> generic 'Ineligible'", () => {
    expect(reasonLabel(null)).toBe("Ineligible");
    expect(reasonLabel(undefined)).toBe("Ineligible");
    expect(reasonLabel("")).toBe("Ineligible");
  });

  it("unknown codes fall back to 'Ineligible (<code>)' so they don't disappear", () => {
    expect(reasonLabel("fake_code_42")).toBe("Ineligible (fake_code_42)");
    expect(reasonLabel("whatever:xyz")).toBe("Ineligible (whatever:xyz)");
  });

  it("every KNOWN_REASON_PREFIXES has at least one SAMPLES entry", () => {
    for (const p of KNOWN_REASON_PREFIXES) {
      const has = Object.keys(SAMPLES).some((k) => k === p || k.startsWith(`${p}:`));
      expect(has, `missing sample for prefix "${p}"`).toBe(true);
    }
  });
});
