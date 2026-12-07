// Read-only: list body/trim/drivetrain/transmissions for every variant.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
async function main() {
  const text = readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m || !["SUPABASE_URL","SUPABASE_KEY"].includes(m[1])) continue;
    let v = m[2]; if ((v.startsWith('"') && v.endsWith('"'))) v = v.slice(1,-1);
    process.env[m[1]] = v;
  }
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });
  const { data } = await c.from("variants").select("id,body,trim,drivetrain,transmissions_available").order("id");
  for (const r of data ?? []) console.log(`${r.id}\t${r.trim}\tbody=${r.body}\tdt=${JSON.stringify(r.drivetrain)}\ttr=${JSON.stringify(r.transmissions_available)}`);
}
main();
