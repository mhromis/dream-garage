import { describe, expect, it } from "vitest";
import { pickHorsepower } from "../hpPick";

describe("pickHorsepower (D52)", () => {
  it("vpic and ai agree within 10%: vpic wins, confidence high, delta recorded", () => {
    const r = pickHorsepower({ vpic: 290, ai: 295, aiConfidence: "medium" });
    expect(r.source).toBe("vpic");
    expect(r.value).toBe(290);
    expect(r.confidence).toBe("high");
    expect(r.check_me).toBe(false);
    expect(r.vpic_value).toBe(290);
    expect(r.ai_value).toBe(295);
    expect(r.delta_pct).toBeCloseTo(1.7, 1);
  });

  it("Cayman S fixture: vpic 258 vs ai 295 -> ai wins, check_me, low confidence, vpic in provenance", () => {
    const r = pickHorsepower({
      vpic: 258, ai: 295, aiConfidence: "medium",
      aiCitations: ["https://cars.com/porsche/cayman-s/2006/specs"],
    });
    expect(r.source).toBe("ai_web_estimate");
    expect(r.value).toBe(295);
    expect(r.confidence).toBe("low");
    expect(r.check_me).toBe(true);
    expect(r.vpic_value).toBe(258);
    expect(r.delta_pct).toBeCloseTo(12.5, 1);
    expect(r.citations.length).toBe(1);
  });

  it("D43: vpic blank, ai present -> ai wins, stored confidence LOW (not ai's self-rating), check_me", () => {
    const r = pickHorsepower({ vpic: null, ai: 295, aiConfidence: "medium" });
    expect(r.source).toBe("ai_web_estimate");
    expect(r.value).toBe(295);
    expect(r.confidence).toBe("low");           // D43: stored low regardless of AI self-rating
    expect(r.ai_self_confidence).toBe("medium"); // AI's own rating is kept
    expect(r.check_me).toBe(true);              // AI-only is always check_me
    expect(r.vpic_value).toBeNull();
  });

  it("D43: vpic blank, ai 'high' still stored as low with check_me", () => {
    const r = pickHorsepower({ vpic: null, ai: 415, aiConfidence: "high" });
    expect(r.confidence).toBe("low");
    expect(r.ai_self_confidence).toBe("high");
    expect(r.check_me).toBe(true);
  });

  it("ai failed, vpic present -> vpic stored, medium confidence, check_me (no cross-check)", () => {
    const r = pickHorsepower({ vpic: 382, ai: null, aiError: "429_after_retry" });
    expect(r.source).toBe("vpic");
    expect(r.value).toBe(382);
    expect(r.confidence).toBe("medium");
    expect(r.check_me).toBe(true);
    expect(r.ai_call).toBe("failed");
    expect(r.ai_error).toBe("429_after_retry");
  });

  it("neither present -> null, confidence low, no check_me", () => {
    const r = pickHorsepower({ vpic: null, ai: null });
    expect(r.source).toBeNull();
    expect(r.value).toBeNull();
    expect(r.check_me).toBe(false);
  });

  it("boundary: exact 10% disagreement is treated as agreement (vpic wins)", () => {
    const r = pickHorsepower({ vpic: 90, ai: 100, aiConfidence: "medium" });
    expect(r.source).toBe("vpic");
    expect(r.value).toBe(90);
  });

  it("just over 10% -> ai wins, check_me", () => {
    const r = pickHorsepower({ vpic: 89, ai: 100, aiConfidence: "medium" });
    expect(r.source).toBe("ai_web_estimate");
    expect(r.check_me).toBe(true);
  });
});
