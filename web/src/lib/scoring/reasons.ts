// Shared map from scoring-reason codes to plain-language labels.
// Codes come from scoreCar (CarBreakdown.ineligible_reason) and
// scoreGarage (GarageBreakdown.invalid_reason) in ./breakdown.ts.
// Garage-level codes carry a colon-suffix (over_budget:<amount>,
// synergy:<rule>, missing_core:<attribute>, body_not_in_set:<body>),
// so the matcher splits on the FIRST colon and then interprets the
// suffix per-prefix. Unknown codes fall back to "Ineligible (<code>)"
// so a new code shows up in the UI without disappearing silently.

export const KNOWN_REASON_PREFIXES = [
  "not_in_catalog",
  "body_not_in_set",
  "missing_core",
  "slots_not_filled",
  "car_ineligible",
  "over_budget",
  "synergy",
] as const;

export function reasonLabel(code: string | null | undefined): string {
  if (!code) return "Ineligible";
  const i = code.indexOf(":");
  const prefix = i < 0 ? code : code.slice(0, i);
  const suffix = i < 0 ? "" : code.slice(i + 1);
  switch (prefix) {
    case "not_in_catalog":
      return "Not in catalog yet";
    case "body_not_in_set":
      if (!suffix || suffix === "null") return "Body unknown";
      return `Wrong body type (${suffix})`;
    case "missing_core":
      return `Missing required data: ${suffix || "unknown"}`;
    case "slots_not_filled":
      return "Garage not full";
    case "car_ineligible":
      return "At least one car is ineligible";
    case "over_budget": {
      const amt = Number(suffix);
      if (!Number.isFinite(amt)) return "Over budget";
      return `Over budget by $${Math.round(amt).toLocaleString()}`;
    }
    case "synergy":
      if (!suffix) return "Synergy rule violated";
      if (suffix.startsWith("same_generation:")) {
        const gid = suffix.slice("same_generation:".length);
        return `Two cars share a generation (gen ${gid})`;
      }
      if (suffix === "slots_not_filled") return "Garage not full";
      if (suffix === "generation_id_missing") return "A car has no catalog match";
      return `Synergy rule violated (${suffix})`;
    default:
      return `Ineligible (${code})`;
  }
}
