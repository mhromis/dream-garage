// Read-only dry run of calibrate-n-max. Picks the commonness_snapshots
// row that would set N_max for the Sleeper Agents v1 config. Filter:
//   generation_id IS NOT NULL
//   AND status = 'ok'
//   AND query_trim IS NULL
// Ordered by active_count DESC, limit 1. Excludes preflight/control
// all-years rows (Camry, Civic) because those were loaded without a
// generation_id.

import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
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
loadEnv(["SUPABASE_URL", "SUPABASE_KEY"]);

async function main() {
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });

  const { data, error } = await c
    .from("commonness_snapshots")
    .select("id,query_make,query_model,query_trim,year_min,year_max,generation_id,variant_id,active_count,status,source,as_of")
    .not("generation_id", "is", null)
    .eq("status", "ok")
    .is("query_trim", null)
    .order("active_count", { ascending: false })
    .limit(5);
  if (error) throw new Error(error.message);
  const rows = data ?? [];

  console.log(`Top 5 rows matching the N_max filter (gen_id not null, status ok, query_trim null):`);
  for (const r of rows) {
    console.log(`  id=${r.id}  active_count=${r.active_count}  gen_id=${r.generation_id}  ` +
      `${r.query_make}/${r.query_model} ${r.year_min}-${r.year_max}  as_of=${r.as_of}`);
  }

  if (rows.length === 0) {
    console.log("\nNO ROWS MATCH. calibrate-n-max would error out.");
    return;
  }
  const chosen = rows[0];
  console.log(`\nSelected row:`);
  console.log(`  id=${chosen.id}`);
  console.log(`  generation_id=${chosen.generation_id}`);
  console.log(`  query_make=${chosen.query_make}`);
  console.log(`  query_model=${chosen.query_model}`);
  console.log(`  query_trim=${chosen.query_trim}`);
  console.log(`  year_min=${chosen.year_min}, year_max=${chosen.year_max}`);
  console.log(`  active_count=${chosen.active_count}`);
  console.log(`  as_of=${chosen.as_of}`);

  // Also list the top 5 all rows (any filter), for context.
  const { data: all } = await c
    .from("commonness_snapshots")
    .select("id,query_make,query_model,generation_id,active_count,as_of")
    .order("active_count", { ascending: false })
    .limit(5);
  console.log(`\nFor context, top 5 rows overall (any status/filter):`);
  for (const r of all ?? []) {
    console.log(`  id=${r.id}  active_count=${r.active_count}  gen_id=${r.generation_id}  ${r.query_make}/${r.query_model}  as_of=${r.as_of}`);
  }
}
main().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
