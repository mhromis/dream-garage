// D52: pick a horsepower from the vPIC + AI pair.
//
// Rule:
//   - vPIC only (AI failed):     store vPIC, confidence medium, check_me (no cross-check).
//   - AI only (vPIC blank):      store AI, confidence from AI, check_me if AI confidence is low.
//   - Both, delta <= 10%:        store vPIC, confidence high, agreement in provenance.
//   - Both, delta  > 10%:        store AI, confidence low, check_me, vPIC in provenance.
//   - Neither:                   null, confidence low.
//
// The delta is relative to the AI value (the reference for the known
// bad vPIC cases): |vpic - ai| / ai. provenance.horsepower always
// includes vpic_value when vPIC had one, regardless of which value won.

export const HP_DISAGREEMENT_THRESHOLD = 0.10;

export type HpSource = "vpic" | "ai_web_estimate" | null;
export type HpConfidence = "high" | "medium" | "low";

export interface HpPickInput {
  vpic: number | null;
  ai: number | null;
  aiConfidence?: HpConfidence;   // from the AI response
  aiCitations?: string[];
  aiFetchedAt?: string;
  vpicFetchedAt?: string;
  aiError?: string;              // set when the AI call failed
}

export interface HpProvenance {
  source: HpSource;
  confidence: HpConfidence;                   // what is stored on the row
  ai_self_confidence: HpConfidence | null;    // the AI's own self-rating (D43: never trusted)
  value: number | null;
  vpic_value: number | null;
  ai_value: number | null;
  delta_pct: number | null;         // |vpic-ai|/ai, when both exist
  check_me: boolean;
  citations: string[];
  vpic_fetched_at: string | null;
  ai_fetched_at: string | null;
  ai_call: "ok" | "failed" | "skipped";
  ai_error: string | null;
}

export function pickHorsepower(inp: HpPickInput): HpProvenance {
  const vpic = inp.vpic ?? null;
  const ai = inp.ai ?? null;
  const aiConf = inp.aiConfidence ?? "low";
  const citations = inp.aiCitations ?? [];
  const aiFetched = inp.aiFetchedAt ?? null;
  const vpicFetched = inp.vpicFetchedAt ?? null;
  const aiCall: HpProvenance["ai_call"] = inp.aiError ? "failed" : (ai == null ? "skipped" : "ok");
  const aiError = inp.aiError ?? null;

  // D43 rule: anything that ultimately comes from an AI estimate is
  // stored with confidence "low" regardless of what the AI said about
  // itself. The AI's self-rating is still captured in
  // ai_self_confidence so a reviewer can see when the AI was itself
  // unsure.
  const aiSelf: HpConfidence | null = ai != null ? aiConf : null;
  const base = {
    vpic_value: vpic,
    ai_value: ai,
    ai_self_confidence: aiSelf,
    citations,
    vpic_fetched_at: vpicFetched,
    ai_fetched_at: aiFetched,
    ai_call: aiCall,
    ai_error: aiError,
  };

  if (vpic == null && ai == null) {
    return { ...base, source: null, confidence: "low", value: null, delta_pct: null, check_me: false };
  }
  if (vpic != null && ai == null) {
    // vPIC-only (AI failed or not run): still store, but medium confidence
    // and check_me because we never got a cross-check.
    return { ...base, source: "vpic", confidence: "medium", value: vpic, delta_pct: null, check_me: true };
  }
  if (vpic == null && ai != null) {
    // AI-only: D43 forces confidence low and check_me true, regardless
    // of the AI's self-rating.
    return {
      ...base,
      source: "ai_web_estimate",
      confidence: "low",
      value: ai,
      delta_pct: null,
      check_me: true,
    };
  }

  // Both present.
  const delta = Math.abs((vpic as number) - (ai as number)) / (ai as number);
  const deltaPct = Math.round(delta * 1000) / 10; // one decimal percent
  if (delta <= HP_DISAGREEMENT_THRESHOLD) {
    return {
      ...base, source: "vpic", confidence: "high", value: vpic,
      delta_pct: deltaPct, check_me: false,
    };
  }
  return {
    ...base, source: "ai_web_estimate", confidence: "low", value: ai,
    delta_pct: deltaPct, check_me: true,
  };
}
