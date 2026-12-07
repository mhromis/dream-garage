// Max-approved one-shot: delete exactly three preflight rows.
//   vin_patterns where vin_pattern = '6G2EP57W9'
//   variants where id = 57
//   generations where id = 57
// Deletes in that order to respect FK ordering. Confirms counts.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvLocal(keys: string[]): void {
  const envPath = path.join(__dirname, "..", ".env.local");
  if (!existsSync(envPath)) throw new Error(".env.local not found");
  const text = readFileSync(envPath, "utf8");
  const wanted = new Set(keys);
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const k = m[1];
    if (!wanted.has(k)) continue;
    if (process.env[k]?.trim()) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[k] = v;
  }
}

loadEnvLocal(["SUPABASE_URL", "SUPABASE_KEY"]);

async function main() {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.SUPABASE_URL!;
  const key = process.env.SUPABASE_KEY!;
  const c = createClient(url, key, { auth: { persistSession: false } });

  const PATTERN = "6G2EP57W9";
  const VARIANT_ID = 57;
  const GEN_ID = 57;

  // Verify before delete.
  const { data: vpBefore } = await c.from("vin_patterns").select("vin_pattern,variant_id").eq("vin_pattern", PATTERN);
  const { data: varBefore } = await c.from("variants").select("id,generation_id,trim,horsepower").eq("id", VARIANT_ID);
  const { data: genBefore } = await c.from("generations").select("id,make,model_family,generation_code").eq("id", GEN_ID);
  console.log("BEFORE:");
  console.log("  vin_pattern 6G2EP57W9:", JSON.stringify(vpBefore));
  console.log("  variant 57:",            JSON.stringify(varBefore));
  console.log("  generation 57:",         JSON.stringify(genBefore));

  if ((vpBefore?.length ?? 0) !== 1 || (varBefore?.length ?? 0) !== 1 || (genBefore?.length ?? 0) !== 1) {
    console.log("ABORT: exactly one row of each expected; aborting.");
    process.exit(2);
  }

  // Safety check: the variant must belong to the generation we're deleting.
  if (varBefore![0].generation_id !== GEN_ID) {
    console.log("ABORT: variant 57 does not reference generation 57");
    process.exit(2);
  }

  // Delete, in FK order.
  const d1 = await c.from("vin_patterns").delete().eq("vin_pattern", PATTERN);
  if (d1.error) throw new Error(`vp delete: ${d1.error.message}`);
  const d2 = await c.from("variants").delete().eq("id", VARIANT_ID);
  if (d2.error) throw new Error(`variant delete: ${d2.error.message}`);
  const d3 = await c.from("generations").delete().eq("id", GEN_ID);
  if (d3.error) throw new Error(`gen delete: ${d3.error.message}`);

  // Verify after.
  const { data: vpAfter } = await c.from("vin_patterns").select("vin_pattern").eq("vin_pattern", PATTERN);
  const { data: varAfter } = await c.from("variants").select("id").eq("id", VARIANT_ID);
  const { data: genAfter } = await c.from("generations").select("id").eq("id", GEN_ID);
  console.log("AFTER:");
  console.log("  vin_pattern 6G2EP57W9:", JSON.stringify(vpAfter));
  console.log("  variant 57:",            JSON.stringify(varAfter));
  console.log("  generation 57:",         JSON.stringify(genAfter));

  const { count: vpCount } = await c.from("vin_patterns").select("vin_pattern", { count: "exact", head: true });
  const { count: varCount } = await c.from("variants").select("id", { count: "exact", head: true });
  const { count: genCount } = await c.from("generations").select("id", { count: "exact", head: true });
  console.log("TOTAL rows now:");
  console.log("  vin_patterns:", vpCount);
  console.log("  variants:",     varCount);
  console.log("  generations:",  genCount);
}

main().catch((e) => { console.error("delete_failed:", (e as Error).message); process.exit(1); });
