// Preflight: one live Marketcheck /v2/search/car/active call for the
// VE G8 generation (variant 58 PONTIAC / G8 / 2008-2009). Same code
// path the Count listings button drives through /api/commonness/count:
//   - tryReserve against marketcheck budget
//   - countActiveListings (planCount: make/model/year_range/rows=1/start=0)
//   - insertCommonnessIgnore (ON CONFLICT DO NOTHING on the query key)
// No URL is logged (the api_key= stays inside count.ts).

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Neutralize "server-only" so library modules import cleanly in node.
const __require = createRequire(import.meta.url);
const soResolved = __require.resolve("server-only");
const soEmpty = path.join(path.dirname(soResolved), "empty.js");
__require.cache[soResolved] = __require.cache[soEmpty] || {
  id: soResolved, filename: soResolved, loaded: true, exports: {}, children: [], paths: [],
} as unknown as NodeJS.Require["cache"][string];

function loadEnv(keys: string[]) {
  const t = readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
  const w = new Set(keys);
  for (const ln of t.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(ln);
    if (!m || !w.has(m[1]) || process.env[m[1]]) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
loadEnv(["SUPABASE_URL", "SUPABASE_KEY", "MARKETCHECK_API_KEY"]);
process.env.LIVE_CALLS = "1";

async function main() {
  const { tryReserve, statusSnapshot } = await import("../src/lib/marketcheck/budget");
  const { countActiveListings } = await import("../src/lib/marketcheck/count");
  const { effectiveYearMax } = await import("../src/lib/catalog/commonness");
  const { supabaseCatalogStore } = await import("../src/lib/catalog/supabase");

  const VARIANT_ID = 58;
  const variant = (await supabaseCatalogStore.getVariants([VARIANT_ID]))[0];
  if (!variant) throw new Error(`variant ${VARIANT_ID} not found`);
  const gen = await supabaseCatalogStore.getGeneration(variant.generation_id);
  if (!gen) throw new Error(`generation ${variant.generation_id} not found`);
  console.log(`variant ${VARIANT_ID}: ${gen.make} / ${gen.model_family} / ${gen.generation_code} (year_start=${gen.year_start}, year_end=${gen.year_end})`);

  const yearMin = gen.year_start ?? null;
  const yearMax = effectiveYearMax(gen.year_end ?? null);
  console.log(`query window: ${yearMin}-${yearMax}`);

  const preStatus = await statusSnapshot();
  console.log(`budget BEFORE: remaining today=${preStatus.remainingToday}, month=${preStatus.remainingThisMonth}`);

  const reserve = await tryReserve();
  if (!reserve.ok) throw new Error(`budget_cap_hit: ${reserve.cap}`);

  const outcome = await countActiveListings({
    queryMake: gen.make, queryModel: gen.model_family,
    yearMin, yearMax,
  });

  console.log(`\nendpoint: ${outcome.planned.endpoint}`);
  console.log(`query params sent: ${JSON.stringify(outcome.planned.params)}`);
  console.log(`http status: ${outcome.httpStatus}`);
  console.log(`num_found: ${outcome.numFound}`);
  console.log(`derived status: ${outcome.status}`);
  console.log(`as_of (UTC): ${outcome.asOf}`);
  if (outcome.errorKind) console.log(`errorKind: ${outcome.errorKind}`);

  if (outcome.status === "error" || outcome.numFound == null) {
    console.log("\nNo row inserted (count failed).");
    process.exit(0);
  }

  const row = await supabaseCatalogStore.insertCommonnessIgnore({
    query_make: gen.make, query_model: gen.model_family, query_trim: null,
    year_min: yearMin, year_max: yearMax,
    generation_id: gen.id, variant_id: null,
    active_count: outcome.numFound,
    status: outcome.status,
    source: "marketcheck",
    as_of: outcome.asOf,
  });
  console.log(`\nINSERTED commonness_snapshots row:`);
  console.log(`  id=${row.id} generation_id=${row.generation_id} variant_id=${row.variant_id}`);
  console.log(`  query_make=${row.query_make} query_model=${row.query_model} query_trim=${row.query_trim}`);
  console.log(`  year_min=${row.year_min} year_max=${row.year_max}`);
  console.log(`  active_count=${row.active_count} status=${row.status} source=${row.source} as_of=${row.as_of}`);

  const postStatus = await statusSnapshot();
  console.log(`\nbudget AFTER: remaining today=${postStatus.remainingToday}, month=${postStatus.remainingThisMonth}`);
}
main().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
