// Shared types for the carimage.dev integration. No I/O here.

export type Confidence = "high" | "medium" | "low";

export interface ResolveInput {
  year: number;
  make: string;
  model: string;
  trim?: string | null;
}

// carimage.dev identifies a car by the (make_slug, model_slug, year)
// triple. There's no opaque vehicle_id; we pass those three together
// on every render call.
export interface ResolvedVehicle {
  makeSlug: string;
  modelSlug: string;
  year: number;
  confidence: Confidence;
  displayMake: string;
  displayModel: string;
}

export type ResolveResult =
  | { kind: "ok"; vehicle: ResolvedVehicle }
  | { kind: "no_match" }                              // 404 or extracted-year mismatch
  | { kind: "low_confidence" }                        // confidence === "low"
  | { kind: "fetch_failed" };

export type RenderResult =
  | { kind: "ok"; bytes: Uint8Array; contentType: string; used: number | null; included: number | null }
  | { kind: "quota_exceeded" }                        // HTTP 402
  | { kind: "rate_limited"; retryAfterSec: number | null } // HTTP 429 or 503
  | { kind: "timeout" }
  | { kind: "fetch_failed" };
