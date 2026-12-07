// GET /api/garage           returns the stored GarageState (empty if no file)
// PUT /api/garage           body = GarageState; replaces the file atomically.
//                           If the state carries a challenge, re-score the
//                           garage with the current slots and save the
//                           breakdown alongside (D34, D47).

import "server-only";
import { NextResponse } from "next/server";
import { readGarage, validateGarageState, writeGarage } from "@/lib/garage/persist";
import { orchestrateGarageScore, loadPromptConfig } from "@/lib/garage/scoreGarage";
import { supabaseCatalogStore } from "@/lib/catalog/supabase";

export async function GET() {
  const state = await readGarage();
  return NextResponse.json(state);
}

export async function PUT(req: Request) {
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ errors: ["body_not_json"] }, { status: 400 }); }
  const v = validateGarageState(body);
  if (!v.ok) return NextResponse.json({ errors: [v.error] }, { status: 400 });
  const state = v.state;
  // Re-score automatically whenever the garage changes. Pure + offline.
  if (state.challenge && state.challenge.opens_at) {
    let breakdown;
    try {
      breakdown = await orchestrateGarageScore(
        state.slots, state.challenge.opens_at,
        supabaseCatalogStore, loadPromptConfig, state.challenge.prompt_id,
      );
    } catch (e) {
      const msg = (e as Error).message;
      console.warn("garage_score_failed:", msg);
      // Leave the on-disk breakdown as-is and surface the error so the
      // UI can show "scoring failed: <msg>" instead of silently
      // flipping to "no challenge yet".
      return NextResponse.json({ ok: false, scoring_error: msg }, { status: 500 });
    }
    state.breakdown = breakdown;
  } else {
    state.breakdown = null;
  }
  try {
    await writeGarage(state);
    return NextResponse.json({ ok: true, breakdown: state.breakdown });
  } catch (e) {
    return NextResponse.json({ errors: [`write_failed: ${(e as Error).message}`] }, { status: 500 });
  }
}
