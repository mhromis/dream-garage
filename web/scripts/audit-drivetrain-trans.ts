// Read-only: list drivetrain + transmissions_available for every
// variant currently in Supabase (14 samples + G8 = 15 expected).
// No writes.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadEnvLocal(keys: string[]): void {
  const envPath = path.join(__dirname, "..", ".env.local");
  const text = readFileSync(envPath, "utf8");
  const wanted = new Set(keys);
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !wanted.has(m[1])) continue;
    if (process.env[m[1]]?.trim()) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
if (!existsSync(path.join(__dirname, "..", ".env.local"))) throw new Error(".env.local not found");
loadEnvLocal(["SUPABASE_URL", "SUPABASE_KEY"]);

async function main() {
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });

  const { data: vars, error } = await c
    .from("variants")
    .select("id,year,trim,drivetrain,transmissions_available,generation_id")
    .order("id");
  if (error) throw new Error(error.message);
  const { data: gens } = await c
    .from("generations")
    .select("id,make,model_family,generation_code")
    .order("id");
  const gMap = new Map((gens ?? []).map((g) => [g.id, g]));

  console.log(`Total variants: ${vars?.length ?? 0}`);
  console.log("");
  console.log("id | make | family | gen | year | trim | drivetrain | transmissions_available");
  console.log("---|------|--------|-----|------|------|------------|-----------------------");
  for (const v of vars ?? []) {
    const g = gMap.get(v.generation_id) as { make?: string; model_family?: string; generation_code?: string } | undefined;
    const trans = Array.isArray(v.transmissions_available) ? `[${v.transmissions_available.join(", ")}]` : String(v.transmissions_available);
    console.log(`${v.id} | ${g?.make ?? "?"} | ${g?.model_family ?? "?"} | ${g?.generation_code ?? "?"} | ${v.year} | ${v.trim ?? "null"} | ${JSON.stringify(v.drivetrain)} | ${trans}`);
  }

  // Distinct drivetrain values currently stored.
  const dts = new Set((vars ?? []).map((v) => JSON.stringify(v.drivetrain)));
  console.log("\nDistinct drivetrain values:", [...dts]);

  // Distinct transmission codes across all rows.
  const codes = new Set<string>();
  for (const v of vars ?? []) {
    for (const t of (v.transmissions_available as string[] | null) ?? []) codes.add(t);
  }
  console.log("Distinct transmission codes:", [...codes].sort());
}

main().catch((e) => { console.error(e); process.exit(1); });
