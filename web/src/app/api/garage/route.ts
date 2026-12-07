// GET /api/garage           returns the stored GarageState (empty if no file).
//                           Slots saved as catalog misses get a catalog
//                           READ re-check (no writes to the catalog, no
//                           provider or AI calls); when any slot now hits,
//                           the garage is re-scored and saved once. Also
//                           re-scored when the saved breakdown used a
//                           different budget than the prompt's current one.
// PUT /api/garage           body = GarageState; replaces the file atomically.
//                           If the state carries a challenge, re-score the
//                           garage with the current slots and save the
//                           breakdown alongside (D34, D47).

import "server-only";
import { NextResponse } from "next/server";
import { readGarage, validateGarageState, writeGarage } from "@/lib/garage/persist";
import { orchestrateGarageScore, loadPromptConfig } from "@/lib/garage/scoreGarage";
import { supabaseCatalogStore } from "@/lib/catalog/supabase";
import { catalogLookup } from "@/lib/catalog/read";
import { lookupCommonness, effectiveYearMax } from "@/lib/catalog/commonness";
import { refreshStaleSlots } from "@/lib/garage/refreshCatalog";
import { breakdownBudgetStale } from "@/lib/garage/staleScore";
import type { GarageState } from "@/lib/garage/types";

export async function GET() {
  const state = await readGarage();
  const { slots, refreshed } = await refreshStaleSlots(state.slots, {
    lookup: (vin, listingTrim) => catalogLookup(supabaseCatalogStore, { vin, listingTrim }),
    commonness: (read) => lookupCommonness(supabaseCatalogStore, {
      generationId: read.generation.id,
      queryMake: read.generation.make,
      queryModel: read.generation.model_family,
      yearMin: read.generation.year_start ?? null,
      yearMax: effectiveYearMax(read.generation.year_end ?? null),
    }),
  });
  let stale = false;
  if (state.challenge?.prompt_id) {
    try { stale = breakdownBudgetStale(state, loadPromptConfig(state.challenge.prompt_id).budget); }
    catch { stale = false; }
  }
  if (refreshed.length === 0 && !stale) return NextResponse.json(state);
  const next: GarageState = { ...state, slots };
  const res = await scoreAndWrite(next);
  if (!res.ok) {
    // Scoring or write failed: serve the refreshed slots anyway with
    // the old breakdown; the next real edit saves and re-scores.
    return NextResponse.json({ ...next, breakdown: state.breakdown ?? null });
  }
  return NextResponse.json(next);
}

type WriteResult = { ok: true } | { ok: false; status: number; body: Record<string, unknown> };

// Re-score (when a challenge is set) and write. Mutates state.breakdown.
async function scoreAndWrite(state: GarageState): Promise<WriteResult> {
  if (state.challenge && state.challenge.opens_at) {
    try {
      state.breakdown = await orchestrateGarageScore(
        state.slots, state.challenge.opens_at,
        supabaseCatalogStore, loadPromptConfig, state.challenge.prompt_id,
      );
    } catch (e) {
      const msg = (e as Error).message;
      console.warn("garage_score_failed:", msg);
      // Leave the on-disk breakdown as-is and surface the error so the
      // UI can show "scoring failed: <msg>" instead of silently
      // flipping to "no challenge yet".
      return { ok: false, status: 500, body: { ok: false, scoring_error: msg } };
    }
  } else {
    state.breakdown = null;
  }
  try {
    await writeGarage(state);
    return { ok: true };
  } catch (e) {
    return { ok: false, status: 500, body: { errors: [`write_failed: ${(e as Error).message}`] } };
  }
}

export async function PUT(req: Request) {
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ errors: ["body_not_json"] }, { status: 400 }); }
  const v = validateGarageState(body);
  if (!v.ok) return NextResponse.json({ errors: [v.error] }, { status: 400 });
  const state = v.state;
  // Re-score automatically whenever the garage changes. Pure + offline.
  const res = await scoreAndWrite(state);
  if (!res.ok) return NextResponse.json(res.body, { status: res.status });
  return NextResponse.json({ ok: true, breakdown: state.breakdown });
}
