// CLI wrapper around pickNmax: reads commonness_snapshots, picks the
// N_max row (generation_id NOT NULL, status='ok', query_trim IS NULL,
// largest active_count), writes it into
// data/prompts/sleeper-agents.v1.json. Idempotent.

import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..", "..");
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
  const { pickNmax } = await import("../src/lib/scoring/calibrateNmax");
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });

  const { data, error } = await c
    .from("commonness_snapshots")
    .select("id,active_count,as_of,status,query_trim,generation_id,query_make,query_model,year_min,year_max")
    .order("active_count", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);

  const result = pickNmax(data ?? []);
  console.log(`N_max=${result.N_max} id=${result.snapshot_id} gen_id=${result.generation_id} as_of=${result.as_of}`);
  console.log(`N_max_source="${result.N_max_source}"`);

  const cfgPath = path.join(REPO_ROOT, "data", "prompts", "sleeper-agents.v1.json");
  const raw = readFileSync(cfgPath, "utf8");
  const cfg = JSON.parse(raw);
  const before = { N_max: cfg.log_bounds?.N_max, N_max_source: cfg.log_bounds?.N_max_source };
  cfg.log_bounds = { N_min: cfg.log_bounds?.N_min ?? 30, N_max: result.N_max, N_max_source: result.N_max_source };
  writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + "\n");
  console.log(`wrote ${cfgPath}`);
  console.log(`  before: N_max=${before.N_max} source="${before.N_max_source}"`);
  console.log(`  after:  N_max=${result.N_max} source="${result.N_max_source}"`);
}
main().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
