// Live EPA fuel-economy calls for every variant, 1s spacing.
// Max-approved. No Anthropic calls. Prints before/after per row plus
// the raw EPA trany strings so provenance.transmissions_available can
// be rebuilt from this transcript. Also reads the on-disk vPIC
// decodes to produce a TransmissionStyle fallback per row.

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.join(__dirname, "..", "..");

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
loadEnvLocal(["SUPABASE_URL", "SUPABASE_KEY"]);

interface Row {
  id: number;
  year: number;
  make: string;
  model: string;
  trim: string | null;
  body: string | null;
  cylinders: number | null;
  displacement_l: number | null;
  drivetrain_stored: string | null;
  trans_stored: string[];
  vpic_transmission_style: string | null;
  vpic_transmission_speeds: string | null;
}

async function main() {
  const { createClient } = await import("@supabase/supabase-js");
  const c = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, { auth: { persistSession: false } });

  const { data: vars } = await c.from("variants").select("id,year,trim,body,cylinders,displacement_l,drivetrain,transmissions_available,generation_id").order("id");
  const { data: gens } = await c.from("generations").select("id,make,model_family");
  const gMap = new Map((gens ?? []).map((g) => [g.id, g]));

  // Match variants to on-disk vPIC decodes.
  const vpicByVin = new Map<string, Record<string, unknown>>();
  const nhtsaDir = path.join(REPO_ROOT, "outputs", "cache", "nhtsa-decode");
  if (existsSync(nhtsaDir)) {
    const { readdirSync } = await import("node:fs");
    for (const f of readdirSync(nhtsaDir)) {
      if (!f.endsWith(".json")) continue;
      const txt = readFileSync(path.join(nhtsaDir, f), "utf8");
      const vin = f.replace(/\.json$/, "");
      try {
        const j = JSON.parse(txt);
        // cachedJson wraps with meta; unwrap if present.
        const root = j.payload ?? j.value ?? j;
        const r = (root.Results?.[0] ?? {}) as Record<string, unknown>;
        if (r.TransmissionStyle !== undefined) vpicByVin.set(vin, r);
      } catch {}
    }
  }
  // Fallback: spike-2/NN/vpic_decode.json. Walk by index to recover VIN.
  const spike2Dir = path.join(REPO_ROOT, "outputs", "spike-2");
  if (existsSync(spike2Dir)) {
    const { readdirSync } = await import("node:fs");
    for (const sub of readdirSync(spike2Dir)) {
      const dp = path.join(spike2Dir, sub);
      const vpicPath = path.join(dp, "vpic_decode.json");
      const summaryPath = path.join(dp, "summary.json");
      if (!existsSync(vpicPath) || !existsSync(summaryPath)) continue;
      try {
        const summary = JSON.parse(readFileSync(summaryPath, "utf8"));
        const vin = summary.vin as string;
        if (!vin || vpicByVin.has(vin)) continue;
        const v = JSON.parse(readFileSync(vpicPath, "utf8"));
        const r = (v.Results?.[0] ?? {}) as Record<string, unknown>;
        vpicByVin.set(vin, r);
      } catch {}
    }
  }

  // We don't have variants.vin, so match via vin_patterns -> variants.
  const { data: vps } = await c.from("vin_patterns").select("vin_pattern,variant_id");
  // The vin_pattern is 9 chars, we need the full VIN to look up vpic.
  // The spike-3b data's filename IS the full VIN. Try to find any VIN
  // whose pattern matches this vin_pattern.
  const patternToVin = new Map<string, string>();
  for (const vin of vpicByVin.keys()) {
    if (vin.length !== 17) continue;
    const pat = vin.slice(0, 8) + vin[9];
    patternToVin.set(pat, vin);
  }

  // Autotrader listing drivetrain, by index.
  const listingDriveByIdx = new Map<number, string>();
  if (existsSync(spike2Dir)) {
    const { readdirSync } = await import("node:fs");
    for (const sub of readdirSync(spike2Dir)) {
      const html = path.join(spike2Dir, sub, "page.html");
      if (!existsSync(html)) continue;
      try {
        const txt = readFileSync(html, "utf8");
        const m = /"driveType":\{"description":"([^"]+)"/.exec(txt);
        if (m) listingDriveByIdx.set(Number(sub), m[1]);
      } catch {}
    }
  }

  // Load vin per spike-2 idx -> variant_id
  const vinByIdx = new Map<number, string>();
  if (existsSync(spike2Dir)) {
    const { readdirSync } = await import("node:fs");
    for (const sub of readdirSync(spike2Dir)) {
      const summaryPath = path.join(spike2Dir, sub, "summary.json");
      if (!existsSync(summaryPath)) continue;
      try {
        const j = JSON.parse(readFileSync(summaryPath, "utf8"));
        if (j.vin) vinByIdx.set(Number(sub), j.vin);
      } catch {}
    }
  }

  const rows: Row[] = [];
  for (const v of vars ?? []) {
    const g = gMap.get(v.generation_id) as { make?: string; model_family?: string } | undefined;
    const vp = vps?.find((p) => p.variant_id === v.id);
    let vin = vp ? patternToVin.get(vp.vin_pattern) : undefined;
    if (!vin) {
      // match via spike-2 (idx = v.id works for ids 1..11).
      vin = vinByIdx.get(v.id) ?? undefined;
    }
    const vpic = vin ? vpicByVin.get(vin) : undefined;
    rows.push({
      id: v.id,
      year: v.year,
      make: g?.make ?? "",
      model: g?.model_family ?? "",
      trim: v.trim,
      body: v.body,
      cylinders: v.cylinders,
      displacement_l: v.displacement_l,
      drivetrain_stored: v.drivetrain,
      trans_stored: (v.transmissions_available as string[]) ?? [],
      vpic_transmission_style: (vpic?.TransmissionStyle as string) || null,
      vpic_transmission_speeds: (vpic?.TransmissionSpeeds as string) || null,
    });
  }

  console.log(`Loaded ${rows.length} variants. vPIC decodes available for ${rows.filter(r => r.vpic_transmission_style).length}.`);
  console.log("");

  // Fire collectTransmissions per row with 1s spacing.
  const { collectTransmissions } = await import("../src/lib/epa/fueleconomy");

  console.log("--- EPA collectTransmissions results (live) ---");
  const outputs: Array<{ id: number; car: string; body: string | null; stored: string[]; vpicRaw: string | null; epaCodes: string[]; epaProbed: string[]; listing: string | undefined }> = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (i > 0) await new Promise((res) => setTimeout(res, 1000));
    const label = `${r.year} ${r.make} ${r.model}${r.trim ? " " + r.trim : ""}`;
    let codes: string[] = [];
    let probed: string[] = [];
    try {
      const tc = await collectTransmissions(r.year, r.make, r.model, {
        displacementL: r.displacement_l,
        cylinders: r.cylinders,
        transmission: "",
        drivetrain: "",
      });
      codes = tc.codes;
      probed = tc.probedTrany;
    } catch (e) {
      console.log(`  id=${r.id} ${label} -- EPA error: ${(e as Error).message}`);
    }
    const vpicRaw = [r.vpic_transmission_style, r.vpic_transmission_speeds].filter(Boolean).join(" ") || null;
    const listing = listingDriveByIdx.get(r.id);
    outputs.push({
      id: r.id, car: label, body: r.body, stored: r.trans_stored,
      vpicRaw, epaCodes: codes, epaProbed: probed, listing,
    });
    console.log(`  id=${r.id} [${label}]  body=${r.body}  stored=${JSON.stringify(r.trans_stored)}`);
    console.log(`    vpic_raw="${vpicRaw ?? ""}"  listing_drive="${listing ?? ""}"`);
    console.log(`    EPA probed: ${JSON.stringify(probed)}`);
    console.log(`    EPA codes:  ${JSON.stringify(codes)}`);
  }

  // Print the before/after table.
  console.log("\n--- BEFORE / AFTER TABLE (transmissions + drivetrain) ---");
  console.log("id | car | body | drivetrain(before) | drivetrain(after,source) | transmissions(before) | transmissions(after,source)");
  for (const o of outputs) {
    const row = rows.find((r) => r.id === o.id)!;
    // Target transmission chain: EPA codes -> vPIC fallback -> stay empty.
    let transAfter = "";
    let transSrc = "";
    if (o.epaCodes.length > 0) {
      transAfter = JSON.stringify(o.epaCodes);
      transSrc = "epa";
    } else if (o.vpicRaw) {
      transAfter = `[vpic_fallback "${o.vpicRaw}"]`;
      transSrc = "vpic";
    } else {
      transAfter = "[]";
      transSrc = "none";
    }
    // Target drivetrain: canonical from listing (if present) else existing vpic-canonicalized.
    const listingRaw = o.listing;
    let dtAfter = "";
    let dtSrc = "";
    const body = row.body;
    const bodyLow = (body || "").toLowerCase();
    const canonFrom = (raw: string): string | null => {
      const t = raw.toLowerCase();
      if (/all[-\s]?wheel|awd/.test(t)) return "awd";
      if (/4\s*wheel|4wd|4x4/.test(t)) return bodyLow === "truck" || bodyLow === "suv" ? "4wd" : "awd";
      if (/front/.test(t)) return "fwd";
      if (/rear|^2wd/.test(t)) return "rwd";
      return null;
    };
    if (listingRaw) {
      const c2 = canonFrom(listingRaw);
      if (c2) { dtAfter = c2; dtSrc = "listing"; }
    }
    if (!dtAfter && row.drivetrain_stored && row.drivetrain_stored !== "null") {
      const c2 = canonFrom(row.drivetrain_stored);
      if (c2) { dtAfter = c2; dtSrc = "vpic(stored)"; }
    }
    if (!dtAfter) { dtAfter = "null"; dtSrc = "none"; }
    console.log(`${o.id} | ${o.car} | ${o.body} | ${JSON.stringify(row.drivetrain_stored)} | ${dtAfter} (${dtSrc}, raw=${JSON.stringify(listingRaw || row.drivetrain_stored)}) | ${JSON.stringify(o.stored)} | ${transAfter} (${transSrc})`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
