import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parsePromptConfig } from "../config";

const REPO = path.resolve(__dirname, "..", "..", "..", "..", "..");
const CFG_PATH = path.join(REPO, "data", "prompts", "sleeper-agents.v1.json");

describe("Sleeper Agents v1 config", () => {
  const raw = JSON.parse(readFileSync(CFG_PATH, "utf8"));
  const cfg = parsePromptConfig(raw);

  it("parses cleanly and matches the design", () => {
    expect(cfg.prompt_id).toBe("sleeper-agents");
    expect(cfg.scoring_version).toBe("v1");
    expect(cfg.budget).toBe(65000);
    expect(cfg.slots).toBe(3);
    expect(cfg.opens_at).toBeNull();                        // filled at challenge time (D53)
    expect(cfg.combiner).toBe("geometric");
    expect(cfg.rarity_grain).toBe("generation");
    expect(cfg.garage_mode).toBe("sum");
  });

  it("attributes: rarity direction is NORMAL (log_rarity already rewards low n)", () => {
    const rarity = cfg.attributes.find((a) => a.id === "rarity");
    expect(rarity?.direction).toBe("normal");
    expect(rarity?.role).toBe("core");
    const perf = cfg.attributes.find((a) => a.id === "performance");
    expect(perf?.direction).toBe("normal");
    expect(perf?.role).toBe("core");
    expect(perf?.weight).toBe(45);
    const quiet = cfg.attributes.find((a) => a.id === "quiet");
    expect(quiet?.role).toBe("supporting");
    expect(quiet?.weight).toBe(35);
  });

  it("universal_overrides only zero reliability; power_to_weight and miles_per_year default stay 5", () => {
    expect(cfg.universal_overrides.reliability).toBe(0);
    expect(cfg.universal_overrides.power_to_weight).toBeUndefined();
    expect(cfg.universal_overrides.miles_per_year).toBeUndefined();
  });

  it("log bounds are calibrated (N_max filled from commonness_snapshots)", () => {
    expect(cfg.log_bounds.N_min).toBe(30);
    expect(cfg.log_bounds.N_max).toBe(32119);
    expect(cfg.log_bounds.N_max_source).toContain("commonness_snapshots");
    expect(cfg.log_bounds.N_max_source).toContain("as_of=");
    expect(cfg.log_bounds.N_max_source).toContain("generation_id=");
  });

  it("coolness tier points are flipped (Ordinary high) and list_mix is cool_only", () => {
    expect(cfg.coolness.tier_points.Ordinary).toBe(100);
    expect(cfg.coolness.tier_points.Icon).toBe(10);
    expect(cfg.coolness.list_mix).toBe("cool_only");
  });

  it("synergy requires three different generations", () => {
    expect(cfg.synergy).toEqual({ mechanic: "requirement", rule: "three_different_generations" });
  });

  it("anchors are strictly monotonic (either direction)", () => {
    for (const [k, a] of Object.entries(cfg.anchors)) {
      const dir = Math.sign(a[1][0] - a[0][0]);
      for (let i = 1; i < a.length; i++) {
        expect(Math.sign(a[i][0] - a[i - 1][0]), `anchors.${k}[${i}]`).toBe(dir);
      }
    }
  });
});

describe("parsePromptConfig: validation errors are legible", () => {
  it("rejects a bad direction with a path in the message", () => {
    const base = {
      prompt_id: "x", title: "X", blurb: "x",
      scoring_version: "v1", scoring_version_created_at: "2026-11-16",
      budget: 1, slots: 1, opens_at: null,
      eligibility: { catalog_body_in: null, year_min: null, year_max: null, required_tags: [], fuel_type_in: null },
      attributes: [{ id: "x", method: "curve", weight: 1, direction: "sideways", role: "core" }],
      universal_overrides: {},
      combiner: "sum", rarity_grain: "generation",
      coolness: { tier_points: { Icon: 1, Enthusiast: 1, Interesting: 1, Ordinary: 1 }, list_mix: "cool_only" },
      synergy: { mechanic: "none" },
      garage_mode: "sum",
      log_bounds: { N_min: 30, N_max: null, N_max_source: "pending" },
      anchors: {},
      color_family_table: {},
    };
    expect(() => parsePromptConfig(base)).toThrow(/attributes\[0\]\.direction/);
  });
  it("rejects anchors that change monotonic direction mid-sequence", () => {
    const base = {
      prompt_id: "x", title: "X", blurb: "x",
      scoring_version: "v1", scoring_version_created_at: "2026-11-16",
      budget: 1, slots: 1, opens_at: null,
      eligibility: { catalog_body_in: null, year_min: null, year_max: null, required_tags: [], fuel_type_in: null },
      attributes: [],
      universal_overrides: {},
      combiner: "sum", rarity_grain: "generation",
      coolness: { tier_points: { Icon: 1, Enthusiast: 1, Interesting: 1, Ordinary: 1 }, list_mix: "cool_only" },
      synergy: { mechanic: "none" }, garage_mode: "sum",
      log_bounds: { N_min: 30, N_max: null, N_max_source: "pending" },
      anchors: { bad: [[5, 0], [7, 50], [4, 100]] },   // asc then desc
      color_family_table: {},
    };
    expect(() => parsePromptConfig(base)).toThrow(/anchors\.bad/);
  });

  it("accepts strictly descending anchors (lower-is-better curve)", () => {
    const base = {
      prompt_id: "x", title: "X", blurb: "x",
      scoring_version: "v1", scoring_version_created_at: "2026-11-16",
      budget: 1, slots: 1, opens_at: null,
      eligibility: { catalog_body_in: null, year_min: null, year_max: null, required_tags: [], fuel_type_in: null },
      attributes: [],
      universal_overrides: {},
      combiner: "sum", rarity_grain: "generation",
      coolness: { tier_points: { Icon: 1, Enthusiast: 1, Interesting: 1, Ordinary: 1 }, list_mix: "cool_only" },
      synergy: { mechanic: "none" }, garage_mode: "sum",
      log_bounds: { N_min: 30, N_max: null, N_max_source: "pending" },
      anchors: { power_to_weight: [[20, 0], [10, 70], [4, 100]] },
      color_family_table: {},
    };
    expect(() => parsePromptConfig(base)).not.toThrow();
  });
});
