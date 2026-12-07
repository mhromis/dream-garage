// One-off preflight: 2009 Pontiac G8 GXP via Autotrader. Approved by
// Max for exactly one live paste. Runs runIntake() with LIVE_CALLS=1,
// reads back the three catalog rows, and prints a report.
//
// Env is loaded from web/.env.local without printing values. Only the
// keys needed are copied into process.env.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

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
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    process.env[k] = v;
  }
}

loadEnvLocal(["ANTHROPIC_KEY", "SUPABASE_URL", "SUPABASE_KEY", "MARKETCHECK_API_KEY"]);
process.env.LIVE_CALLS = "1";

const URL = "https://www.autotrader.com/cars-for-sale/vehicle/700000002";
const EXPECTED_VIN = "6G2EP57W59L310351";

// Helper: redact anything that even looks like a query param.
function sanitize(x: unknown): unknown {
  if (x == null) return x;
  if (typeof x === "string") return x.replace(/([?&](api_?key|key)=)[^&\s]+/gi, "$1<redacted>");
  if (Array.isArray(x)) return x.map(sanitize);
  if (typeof x === "object") {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(x as Record<string, unknown>)) o[k] = sanitize(v);
    return o;
  }
  return x;
}

function banner(s: string) { console.log(`\n=== ${s} ===`); }

async function main() {
  // Imports MUST come after env is set: catalog/supabase caches the
  // client on first import.
  const { runIntake } = await import("../src/lib/pipeline/intake");
  const { status: budgetStatus } = await import("../src/lib/budget/anthropic");
  const { supabaseCatalogStore } = await import("../src/lib/catalog/supabase");
  const { vinPatternOf } = await import("../src/lib/catalog/types");
  const { decodeVin } = await import("../src/lib/nhtsa/decode");
  const { displayName } = await import("../src/lib/catalog/displayName");
  const PATTERN = vinPatternOf(EXPECTED_VIN);

  banner("Budget BEFORE");
  const bBefore = await budgetStatus("anthropic");
  console.log(JSON.stringify(bBefore, null, 2));

  // Paste #1
  banner("PASTE #1: runIntake(link, LIVE_CALLS=1)");
  const t0 = Date.now();
  const r1 = await runIntake({ input: URL });
  console.log(`runIntake took ${Date.now() - t0} ms`);
  console.log("errors:", r1.errors ?? []);
  if (!r1.car) { console.log("no car returned; r1:", sanitize(r1)); process.exit(2); }
  console.log("VIN:", r1.car.vin);
  if (r1.car.vin !== EXPECTED_VIN) {
    console.log("UNEXPECTED VIN — stopping before any Supabase reads.");
    process.exit(2);
  }

  banner("vPIC values used");
  const rawVpic = await decodeVin(r1.car.vin);
  const res = (rawVpic.Results?.[0] ?? {}) as unknown as Record<string, unknown>;
  const vpicRow = {
    Trim: res.Trim, BodyClass: res.BodyClass, EngineHP: res.EngineHP,
    EngineConfiguration: res.EngineConfiguration, Turbo: res.Turbo,
    FuelTypePrimary: res.FuelTypePrimary, FuelTypeSecondary: res.FuelTypeSecondary,
    DriveType: res.DriveType,
  };
  console.log(JSON.stringify(vpicRow, null, 2));
  console.log("EPA transmissions stored on variant:",
    r1.car.catalog?.read.kind === "hit" ? r1.car.catalog.read.variant.transmissions_available : "n/a");

  banner("Catalog read (returned from pipeline)");
  console.log(JSON.stringify(sanitize(r1.car.catalog), null, 2));

  banner("Catalog name + status rendered on card");
  const read = r1.car.catalog?.read;
  if (read?.kind === "hit") {
    console.log("displayName:", displayName(read.generation, read.variant));
    console.log("status: HIT (catalog_match)");
  } else {
    console.log("status:", read?.kind ?? "null");
  }

  banner("Stored generation (read back by id)");
  if (read?.kind === "hit") {
    const gen = await supabaseCatalogStore.getGeneration(read.generation.id);
    console.log(JSON.stringify(sanitize(gen), null, 2));
  }

  banner("Stored variant (read back by id)");
  if (read?.kind === "hit") {
    const [v] = await supabaseCatalogStore.getVariants([read.variant.id]);
    console.log(JSON.stringify(sanitize(v), null, 2));
  }

  banner("Stored vin_pattern (read back by pattern)");
  const vp = await supabaseCatalogStore.getVinPattern(PATTERN);
  console.log(JSON.stringify(sanitize(vp), null, 2));

  banner("Budget AFTER paste #1");
  const bAfter1 = await budgetStatus("anthropic");
  console.log(JSON.stringify(bAfter1, null, 2));
  const dayDelta = bAfter1.callsToday - bBefore.callsToday;
  console.log(`Delta today: +${dayDelta}`);

  // Paste #2: same link, expect catalog hit + 0 new AI calls.
  banner("PASTE #2: same link");
  const r2 = await runIntake({ input: URL });
  console.log("errors:", r2.errors ?? []);
  if (r2.car) {
    console.log("VIN:", r2.car.vin);
    console.log("catalog.kind:", r2.car.catalog?.read.kind);
  }

  banner("Budget AFTER paste #2");
  const bAfter2 = await budgetStatus("anthropic");
  console.log(JSON.stringify(bAfter2, null, 2));
  const dayDelta2 = bAfter2.callsToday - bAfter1.callsToday;
  console.log(`Delta today (should be 0): +${dayDelta2}`);
}

main().catch((e) => {
  console.error("preflight_failed:", (e as Error).message);
  process.exit(1);
});
