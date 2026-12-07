// Re-run collectTransmissions with the updated library for exactly
// ids 1 (M340i), 6 (Raptor), 12 (Supra 2.0). 1s spacing. Supra hints
// are taken from the on-disk vPIC decode cache since DB has null
// displ/cyl for that row.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..", "..");

function env(k: string): string | null {
  const envPath = path.join(__dirname, "..", ".env.local");
  const t = readFileSync(envPath, "utf8");
  for (const line of t.split(/\r?\n/)) {
    const m = new RegExp(`^\\s*${k}\\s*=\\s*(.*?)\\s*$`).exec(line);
    if (m) { let v = m[1]; if ((v.startsWith('"') && v.endsWith('"'))) v = v.slice(1,-1); return v; }
  }
  return null;
}

async function main() {
  const { collectTransmissions } = await import("../src/lib/epa/fueleconomy");

  const cacheDir = path.join(REPO_ROOT, "outputs", "cache", "nhtsa-decode");
  const vpicByVin = new Map<string, Record<string, unknown>>();
  if (existsSync(cacheDir)) {
    for (const f of readdirSync(cacheDir)) {
      if (!f.endsWith(".json")) continue;
      const vin = f.replace(/\.json$/, "");
      try {
        const j = JSON.parse(readFileSync(path.join(cacheDir, f), "utf8"));
        const root = j.payload ?? j.value ?? j;
        const r = (root.Results?.[0] ?? {}) as Record<string, unknown>;
        if (r.TransmissionStyle !== undefined) vpicByVin.set(vin, r);
      } catch {}
    }
  }

  const rows = [
    { id: 1, year: 2021, make: "BMW",   model: "3 Series", trim: "M340i",  vin: "3MW5U7J05M8B33699" },
    { id: 6, year: 2019, make: "FORD",  model: "F-150",    trim: "Raptor", vin: "1FTFW1RG3KFA52883" },
    { id: 12,year: 2023, make: "TOYOTA",model: "Supra",    trim: "2.0",    vin: "WZ1DB2G08PW367900" },
  ];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (i > 0) await new Promise((res) => setTimeout(res, 1000));
    const vpic = vpicByVin.get(r.vin);
    const displ = vpic ? Number((vpic.DisplacementL as string) || (vpic.DisplacementCC as string) || "") || null : null;
    const cyl = vpic ? Number((vpic.EngineCylinders as string) || "") || null : null;
    const label = `${r.year} ${r.make} ${r.model} ${r.trim}`;
    console.log(`\n--- id=${r.id} ${label} (hints displ=${displ} cyl=${cyl}) ---`);
    try {
      const tc = await collectTransmissions(r.year, r.make, r.model, {
        displacementL: displ, cylinders: cyl, transmission: "", drivetrain: "",
      }, r.trim);
      console.log(`  modelUsed=${tc.modelUsed}`);
      console.log(`  modelsTried=${JSON.stringify(tc.modelsTried)}`);
      console.log(`  probed=${JSON.stringify(tc.probedTrany)}`);
      console.log(`  codes=${JSON.stringify(tc.codes)}`);
    } catch (e) {
      console.log(`  ERROR: ${(e as Error).message}`);
    }
  }
  console.log(`\nSuPABASE_URL set? ${env("SUPABASE_URL") ? "yes" : "no"}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
