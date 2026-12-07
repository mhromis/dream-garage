// POST /api/commonness/count { variantId } -> { ok, snapshot?, error? }
//
// One live Marketcheck count call for the variant's generation, behind:
//   - LIVE_CALLS=1 gate (default offline, CLAUDE.md #9)
//   - MARKETCHECK_API_KEY set (returns marketcheck_disabled otherwise)
//   - marketcheck/budget.ts daily + monthly caps
// On success: inserts one commonness_snapshots row (INSERT ON CONFLICT
// DO NOTHING per D45) with generation_id set, and returns the stored
// snapshot. On non-2xx or network failure: inserts nothing, returns
// error. No URLs are logged (the key goes in `api_key=`).

import { NextResponse } from "next/server";
import { supabaseCatalogStore } from "@/lib/catalog/supabase";
import { effectiveYearMax } from "@/lib/catalog/commonness";
import { countActiveListings, isEnabled } from "@/lib/marketcheck/count";
import { tryReserve } from "@/lib/marketcheck/budget";
import type { CatalogStore } from "@/lib/catalog/store";

interface Body { variantId?: number }

export async function POST(req: Request) {
  if (process.env.LIVE_CALLS !== "1") {
    return NextResponse.json({ ok: false, error: "live_calls_off" }, { status: 503 });
  }
  if (!isEnabled()) {
    return NextResponse.json({ ok: false, error: "marketcheck_disabled" }, { status: 503 });
  }
  let body: Body;
  try { body = (await req.json()) as Body; } catch {
    return NextResponse.json({ ok: false, error: "bad_json" }, { status: 400 });
  }
  const vid = Number(body.variantId);
  if (!Number.isInteger(vid) || vid <= 0) {
    return NextResponse.json({ ok: false, error: "variant_id_invalid" }, { status: 400 });
  }

  const store: CatalogStore = supabaseCatalogStore;
  const variant = (await store.getVariants([vid]))[0];
  if (!variant) {
    return NextResponse.json({ ok: false, error: "variant_not_found" }, { status: 404 });
  }
  const gen = await store.getGeneration(variant.generation_id);
  if (!gen) {
    return NextResponse.json({ ok: false, error: "generation_not_found" }, { status: 404 });
  }

  const yearMin = gen.year_start ?? null;
  const yearMax = effectiveYearMax(gen.year_end ?? null);
  const asOf = new Date().toISOString().slice(0, 10);

  // 24h cache (CLAUDE.md #12): if a same-day snapshot exists for this
  // query key, return it. No budget reserve, no network call. Covers
  // both status=ok and status=suspect_zero, so the user doesn't retry
  // a suspect zero against their budget every click.
  const sameDay = await store.findCommonnessByQueryAndDate(
    gen.make, gen.model_family, yearMin, yearMax, asOf,
  );
  if (sameDay) {
    return NextResponse.json({
      ok: true,
      snapshot: sameDay,
      query: { make: gen.make, model: gen.model_family, year_range: `${yearMin}-${yearMax}`, rows: "1", start: "0" },
      endpoint: "/v2/search/car/active",
      cached: true,
    });
  }

  const reserve = await tryReserve();
  if (!reserve.ok) {
    return NextResponse.json({ ok: false, error: "cap_reached", cap: reserve.cap }, { status: 429 });
  }

  const outcome = await countActiveListings({
    queryMake: gen.make,
    queryModel: gen.model_family,
    yearMin,
    yearMax,
  });

  if (outcome.status === "error" || outcome.numFound == null) {
    return NextResponse.json({
      ok: false,
      error: "count_failed",
      kind: outcome.errorKind,
      httpStatus: outcome.httpStatus,
      endpoint: outcome.planned.endpoint,
    }, { status: 502 });
  }

  const snapshot = await store.insertCommonnessIgnore({
    query_make: gen.make,
    query_model: gen.model_family,
    query_trim: null,
    year_min: yearMin,
    year_max: yearMax,
    generation_id: gen.id,
    variant_id: null,
    active_count: outcome.numFound,
    status: outcome.status,
    source: "marketcheck",
    as_of: outcome.asOf,
  });

  return NextResponse.json({
    ok: true,
    snapshot,
    query: outcome.planned.params,
    endpoint: outcome.planned.endpoint,
    cached: false,
  });
}
