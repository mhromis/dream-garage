// POST /api/garage/load-saved     body = { submission_id, force? }
// Loads a saved submission into the live draft. Catalog blocks are
// rebuilt by read-only lookups against the catalog tables so the next
// PUT re-scores with the same car scores (see loadSavedGarage docs).

import "server-only";
import { NextResponse } from "next/server";
import { readGarage, writeGarage } from "@/lib/garage/persist";
import { loadSavedGarage } from "@/lib/garage/loadSavedGarage";
import { supabaseHistoryStore } from "@/lib/history/supabase";
import { supabaseCatalogStore } from "@/lib/catalog/supabase";

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "body_not_json" }, { status: 400 }); }
  const b = (body ?? {}) as { submission_id?: unknown; force?: unknown };
  if (typeof b.submission_id !== "string" || !b.submission_id) {
    return NextResponse.json({ error: "submission_id_required" }, { status: 400 });
  }
  const force = !!b.force;
  try {
    const r = await loadSavedGarage({
      submissionId: b.submission_id, force,
      getDraft: readGarage, writeDraft: writeGarage,
    }, supabaseHistoryStore, supabaseCatalogStore);
    if (r.kind === "not_found") return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (r.kind === "draft_not_empty") return NextResponse.json({ ok: false, draft_not_empty: true });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: `load_failed: ${(e as Error).message}` }, { status: 500 });
  }
}
