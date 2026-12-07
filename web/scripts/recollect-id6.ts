// Re-run collectTransmissions for id=6 (2019 Ford F-150 Raptor) only,
// with the fixed pickModelVariants (trim-match priority + drivetrain
// filter). Engine + drivetrain hints come from the on-disk vPIC decode
// cache. Any live EPA calls needed are off cached listings; getVehicle
// probes for a single matched EPA model.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

// Neutralize "server-only" so library modules import cleanly in node.
const __require = createRequire(import.meta.url);
const soResolved = __require.resolve("server-only");
const soEmpty = path.join(path.dirname(soResolved), "empty.js");
__require.cache[soResolved] = __require.cache[soEmpty] || { id: soResolved, filename: soResolved, loaded: true, exports: {}, children: [], paths: [] } as unknown as NodeJS.Require["cache"][string];

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..", "..");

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
      } catch { /* ignore */ }
    }
  }

  const row = { id: 6, year: 2019, make: "FORD", model: "F-150", trim: "Raptor", vin: "1FTFW1RG3KFA52883" };
  const vpic = vpicByVin.get(row.vin);
  const displ = vpic ? Number((vpic.DisplacementL as string) || "") || null : null;
  const cyl = vpic ? Number((vpic.EngineCylinders as string) || "") || null : null;
  const drive = vpic ? ((vpic.DriveType as string) || "") : "4WD/4-Wheel Drive/4x4";

  console.log(`\n--- id=${row.id} ${row.year} ${row.make} ${row.model} ${row.trim} ---`);
  console.log(`  hints: displ=${displ} cyl=${cyl} drive="${drive}"`);
  const tc = await collectTransmissions(row.year, row.make, row.model, {
    displacementL: displ, cylinders: cyl, transmission: "", drivetrain: drive,
  }, row.trim);
  console.log(`  modelUsed  = ${tc.modelUsed}`);
  console.log(`  modelsUsed = ${JSON.stringify(tc.modelsUsed)}`);
  console.log(`  modelsTried= ${JSON.stringify(tc.modelsTried)}`);
  console.log(`  probed     = ${JSON.stringify(tc.probedTrany)}`);
  console.log(`  codes      = ${JSON.stringify(tc.codes)}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
