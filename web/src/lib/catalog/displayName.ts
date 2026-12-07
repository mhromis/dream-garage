// displayName: pure function that turns a catalog hit into the name
// an enthusiast reads on the card.
//
// Rules (v0.2 commit 2):
//   - Build from structured fields only: generation_code, model_family,
//     variant.phase, variant.trim. generation_name is NOT used (it
//     carries annotations like "(2nd gen)" and inconsistent spacing).
//   - Lead:
//       * phase if it is a CODE starting with generation_code
//         (987.1, B9.5): the phase code replaces the generation code;
//       * else generation_code, UNLESS the code is ordinal / not a
//         chassis code (contains "gen", e.g. "1st gen"), in which
//         case lead with model_family and put the code in the tag.
//   - Then model_family, dropped when the trim already starts with it
//     (compared case-insensitively, with spaces and hyphens removed):
//     "LS" + "LS400" -> "XF20 LS400".
//   - Then trim.
//   - A descriptive phase ("pre-LCI", "facelift MY2022+", "CBA") stays
//     as a separate tag, never in front of the trim.
//
// Returns { name, phaseTag } so the card can lay them out. The caller
// can still show `generation.generation_name` as a tooltip.

import type { CatalogGeneration, CatalogVariant } from "./types";

// D57: when a variant's identity trim (vPIC's trim at paste time) and
// its AI-named trim-for-engine disagree, the identity trim stays in
// the row's `trim` column and the AI's answer lives in
// provenance.trim.ai_trim_for_engine as a display label. Readers that
// build a human-facing name prefer the AI answer when present.
export function effectiveTrim(variant: CatalogVariant): string | null {
  const prov = variant.provenance as
    { trim?: { ai_trim_for_engine?: string | null } } | undefined;
  const aiTrim = prov?.trim?.ai_trim_for_engine;
  if (typeof aiTrim === "string" && aiTrim.trim().length > 0) return aiTrim;
  return variant.trim ?? null;
}

export interface DisplayName {
  name: string;
  phaseTag: string | null;  // descriptive phase or ordinal code tag
}

// A phase is a "code" when it starts with the generation code and the
// next char (if any) is a dot or digit. '987' alone counts as a code
// (no descriptive tail), '987.1' and 'B9.5' do too.
function phaseIsCode(phase: string, genCode: string): boolean {
  if (!phase || !genCode) return false;
  if (!phase.startsWith(genCode)) return false;
  const tail = phase.slice(genCode.length);
  if (tail === "") return true;
  return /^[.\d]/.test(tail);
}

// A generation_code is "ordinal" (not a chassis code) when it contains
// the word "gen" (case-insensitive). Examples: "1st gen", "2nd gen".
// Real chassis codes never contain "gen".
function isOrdinalCode(code: string): boolean {
  return /\bgen\b/i.test(code);
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[\s-]/g, "");
}

function trimStartsWithFamily(trim: string, family: string): boolean {
  if (!trim || !family) return false;
  return norm(trim).startsWith(norm(family));
}

// "{model} {trim}" for the card title: model_family plus the effective
// trim, family dropped when the trim already starts with it (same rule
// as displayName). The generation and phase go in chips instead.
export function modelTrimName(generation: CatalogGeneration, variant: CatalogVariant): string {
  const family = (generation.model_family || "").trim();
  const trim = (effectiveTrim(variant) || "").trim();
  const familyPart = family && !trimStartsWithFamily(trim, family) ? family : "";
  return [familyPart, trim].filter((p) => p.length > 0).join(" ");
}

export function displayName(
  generation: CatalogGeneration,
  variant: CatalogVariant,
): DisplayName {
  const genCode = generation.generation_code || "";
  const family = (generation.model_family || "").trim();
  const phase = variant.phase || "";
  const trim = (effectiveTrim(variant) || "").trim();

  const ordinalGenCode = genCode && isOrdinalCode(genCode);

  let lead: string;
  let phaseTag: string | null = null;

  if (phase && phaseIsCode(phase, genCode)) {
    lead = phase;
  } else if (ordinalGenCode) {
    lead = "";
    // Ordinal code moves to the tag. If the variant also has a
    // descriptive phase, join the two with " · " so neither is
    // dropped (e.g. "1st gen · facelift MY2028+").
    const descriptive = phase && !phaseIsCode(phase, genCode) ? phase : "";
    phaseTag = descriptive ? `${genCode} · ${descriptive}` : genCode;
  } else {
    lead = genCode;
    if (phase && !phaseIsCode(phase, genCode)) phaseTag = phase;
  }

  // Add family unless the trim already starts with it (LS400 starts
  // with LS; Raptor doesn't start with F-150).
  const familyPart =
    family && !trimStartsWithFamily(trim, family) ? family : "";

  const parts = [lead, familyPart, trim].filter((p) => p && p.length > 0);
  return { name: parts.join(" ").trim(), phaseTag };
}
