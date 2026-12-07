import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
async function main() {
  const txt = readFileSync(path.join(__dirname, "..", ".env.local"), "utf8");
  for (const line of txt.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue; if (!["SUPABASE_URL","SUPABASE_KEY"].includes(m[1])) continue;
    let v = m[2]; if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1,-1);
    process.env[m[1]] = v;
  }
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });
  const { data } = await c.from("variants").select("id,trim,cylinders,displacement_l,engine").in("id",[1,6,12]);
  for (const r of data ?? []) console.log(r);

  // Probe EPA for the three.
  const { listOptions, listModels, getVehicle, pickModelVariants } = await import("../src/lib/epa/fueleconomy");
  console.log("\n--- 2021 BMW model list ---");
  console.log(await listModels(2021, "BMW"));
  console.log("\n--- 2019 FORD model list ---");
  console.log(await listModels(2019, "FORD"));
  console.log("\n--- 2023 TOYOTA Supra options (direct) ---");
  console.log(await listOptions(2023, "TOYOTA", "Supra"));
}
main();
