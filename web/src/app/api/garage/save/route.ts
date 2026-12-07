// POST /api/garage/save    body = { label, note }
// Saves the current garage (read from data/garages/garage.json) under
// its active challenge. The orchestration lives in lib/garage/saveGarage
// so this route is a thin HTTP shell.

import "server-only";
import { NextResponse } from "next/server";
import { readGarage, writeGarage } from "@/lib/garage/persist";
import { saveGarage } from "@/lib/garage/saveGarage";
import { supabaseHistoryStore } from "@/lib/history/supabase";
import { supabaseCatalogStore } from "@/lib/catalog/supabase";
import { orchestrateGarageScore, loadPromptConfig } from "@/lib/garage/scoreGarage";

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "body_not_json" }, { status: 400 }); }
  const b = (body ?? {}) as { label?: unknown; note?: unknown };
  if (typeof b.label !== "string" || b.label.length === 0) {
    return NextResponse.json({ error: "label_required" }, { status: 400 });
  }
  const note = typeof b.note === "string" && b.note.length > 0 ? b.note : null;

  const state = await readGarage();
  if (!state.challenge || !state.challenge.opens_at) {
    return NextResponse.json({ error: "no_challenge" }, { status: 400 });
  }

  try {
    const result = await saveGarage({
      state,
      label: b.label,
      note,
      persistChallengeId: (s) => writeGarage(s),
      computeBreakdown: (s) => orchestrateGarageScore(
        s.slots, s.challenge!.opens_at,
        supabaseCatalogStore, loadPromptConfig, s.challenge!.prompt_id,
      ),
    }, supabaseHistoryStore);
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: `save_failed: ${(e as Error).message}` }, { status: 500 });
  }
}
