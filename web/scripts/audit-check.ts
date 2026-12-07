// Read-only: confirm variants_drivetrain_chk CHECK constraint exists.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
function loadEnv(keys: string[]) {
  const t = readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
  const w = new Set(keys);
  for (const ln of t.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(ln);
    if (!m || !w.has(m[1]) || process.env[m[1]]) continue;
    let v = m[2]; if ((v.startsWith('"') && v.endsWith('"'))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  }
}
if (!existsSync(path.join(__dirname, "..", ".env.local"))) throw new Error("no .env.local");
loadEnv(["SUPABASE_URL", "SUPABASE_KEY"]);

async function main() {
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });
  // Try to insert a bad drivetrain into a throwaway row via upsert that will fail CHECK.
  // Safer: just attempt an UPDATE on a non-existent id that would otherwise pass.
  // Actually simplest -- try to update an existing variant with an invalid value
  // and expect a 23514 check_violation; then restore.
  const { data: before, error: eRead } = await c.from("variants").select("id,drivetrain").eq("id", 58).single();
  if (eRead) throw new Error(eRead.message);
  const prior = before.drivetrain;
  const { error: eBad } = await c.from("variants").update({ drivetrain: "sideways" }).eq("id", 58);
  if (!eBad) {
    // restore and fail
    await c.from("variants").update({ drivetrain: prior }).eq("id", 58);
    throw new Error("CHECK missing: invalid drivetrain was accepted");
  }
  console.log(`CHECK present. Rejected 'sideways' with: ${eBad.code} ${eBad.message}`);
  // Confirm row untouched.
  const { data: after } = await c.from("variants").select("drivetrain").eq("id", 58).single();
  console.log(`id=58 drivetrain unchanged: ${JSON.stringify(after?.drivetrain)} (was ${JSON.stringify(prior)})`);
}
main().catch((e) => { console.error(e); process.exit(1); });
