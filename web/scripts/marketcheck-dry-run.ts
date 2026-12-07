// Marketcheck verify-price dry run.
//
//   npm run verify:plan -- --vin <VIN>
//     Prints the planned request shape (endpoint path, params, UA).
//     NO network. NO api_key in the output.
//
//   npm run verify:live -- --vin <VIN> --yes
//     Requires LIVE_CALLS=1 and --yes. Reserves one budget slot,
//     performs the real /search/car/active call (and falls back to
//     /v2/history/car/{vin} when appropriate), writes the response
//     through the 24h VIN cache, prints the parsed narrow shape.
//     RATE: one call to each of up to two Marketcheck endpoints per
//     invocation, no more.

import { fileURLToPath } from "node:url";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

// Load web/.env.local ONLY for the one key we need. Nothing is echoed.
function loadMarketcheckKey(): void {
  if (process.env.MARKETCHECK_API_KEY?.trim()) return;
  const envPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".env.local");
  if (!existsSync(envPath)) return;
  try {
    const text = readFileSync(envPath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*MARKETCHECK_API_KEY\s*=\s*(.*?)\s*$/.exec(line);
      if (!m) continue;
      let v = m[1];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      process.env.MARKETCHECK_API_KEY = v.trim();
      return;
    }
  } catch {
    // ignore
  }
}
loadMarketcheckKey();

import { planActive, planHistory } from "../src/lib/marketcheck/client";
import { readBudget, DAILY_CAP, MONTHLY_CAP } from "../src/lib/marketcheck/budget";
import { verifyPrice } from "../src/lib/marketcheck/verify";

function arg(name: string): string | undefined {
  const i = process.argv.findIndex((a) => a === `--${name}`);
  if (i >= 0) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(`--${name}=`.length);
  return undefined;
}

function has(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function printPlan(vin: string): void {
  const active = planActive(vin);
  const history = planHistory(vin);
  console.log("plan: marketcheck verify-price");
  console.log(`  vin           : ${vin}`);
  console.log(`  user-agent    : DreamGarage/0.1 (personal project)`);
  console.log(`  endpoint 1    : GET ${active.endpoint}`);
  console.log(`    params      : ${JSON.stringify(active.params)}  (api_key omitted)`);
  console.log(`  endpoint 2    : GET ${history.endpoint}`);
  console.log(`    params      : ${JSON.stringify(history.params)}  (api_key omitted)`);
  console.log(`  cache         : outputs/cache/marketcheck/<vin>.json (24h)`);
  console.log(`  budget        : day<=${DAILY_CAP}, month<=${MONTHLY_CAP} (outputs/budget/marketcheck.json)`);
  console.log(`  env gate      : MARKETCHECK_API_KEY (never printed)`);
  console.log(`  verify rule   : last_seen within 7d AND price within 5% of page price`);
}

async function main() {
  const vin = arg("vin");
  if (!vin) { console.error("missing --vin"); process.exit(1); }
  const live = has("live") || has("yes");
  const plan = has("plan") || !live;

  if (plan && !live) {
    printPlan(vin);
    return;
  }

  // Live path.
  if (process.env.LIVE_CALLS !== "1") {
    console.error("live call refused: set LIVE_CALLS=1 to opt in (per CLAUDE.md)");
    process.exit(2);
  }
  if (!has("yes")) {
    console.error("live call refused: pass --yes to confirm (one real request to each of up to two endpoints)");
    process.exit(2);
  }
  const before = await readBudget();
  console.log(`[verify] before: callsToday=${before.callsToday}/${DAILY_CAP} callsThisMonth=${before.callsThisMonth}/${MONTHLY_CAP}`);

  const r = await verifyPrice({ vin, pageLinkHost: arg("host") ?? null });
  const after = await readBudget();
  console.log(`[verify] after : callsToday=${after.callsToday}/${DAILY_CAP} callsThisMonth=${after.callsThisMonth}/${MONTHLY_CAP}`);

  if (!r.ok) {
    console.log(`[verify] error : ${r.error.kind}${"cap" in r.error ? ` cap=${r.error.cap}` : ""}`);
    return;
  }
  const res = r.result;
  console.log(`[verify] endpoint: ${res.endpoint ?? "none"}  cached=${res.cached}  listingInactive=${res.listingInactive}`);
  if (res.record) {
    console.log("[verify] record:");
    console.log(`  vin        : ${res.record.vin}`);
    console.log(`  price      : ${res.record.price}`);
    console.log(`  miles      : ${res.record.miles}`);
    console.log(`  firstSeen  : ${res.record.firstSeen}`);
    console.log(`  lastSeen   : ${res.record.lastSeen}`);
    console.log(`  dealer     : ${res.record.dealerName}`);
    console.log(`  sourceHost : ${res.record.sourceHost}`);
    console.log(`  listingUrl : ${res.record.listingUrl ? "(present)" : "(none)"}`);
  } else {
    console.log("[verify] no record");
  }
}

main().catch((e) => {
  // Keep this sparse: an error here could come from fetch and we do
  // not want to echo a URL that holds api_key=.
  console.error(`dry-run failed: ${(e as Error).constructor?.name ?? "Error"}`);
  process.exit(1);
});
