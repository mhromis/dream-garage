// Spike 1 test runner. Reads data/samples/link-intake-sample.csv (repo
// root, relative to the Next.js app's parent) and runs runLink() for each.
// Writes results CSV and per-link raw HTML to <repo>/outputs/link-intake/.
// Flags:
//   --dry-run       no network; prints the plan
//   <url>           run a single URL and print its IntakeResult
// Rate: ~2s between requests to the same host.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { runLinkDetailed } from "../src/lib/intake";
import { hostnameOf } from "../src/lib/intake/sites";
import type { IntakeResult } from "../src/lib/intake/types";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const SAMPLE_PATH = path.join(REPO_ROOT, "data", "samples", "link-intake-sample.csv");
const OUT_DIR = path.join(REPO_ROOT, "outputs", "link-intake");

const SAME_HOST_SLEEP_MS = 2000;

interface SampleRow {
  site: string;
  url: string;
  vinSeen: string;
  priceSeen: string;
  milesSeen: string;
  notes: string;
}

function parseCsv(text: string): SampleRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];
  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idx = (k: string) => headers.indexOf(k);
  const rows: SampleRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    rows.push({
      site: cols[idx("site")] ?? "",
      url: cols[idx("url")] ?? "",
      vinSeen: cols[idx("vin_seen")] ?? "",
      priceSeen: cols[idx("price_seen")] ?? "",
      milesSeen: cols[idx("miles_seen")] ?? "",
      notes: cols[idx("notes")] ?? "",
    });
  }
  return rows;
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQ = false;
      else cur += c;
    } else {
      if (c === ",") { out.push(cur); cur = ""; }
      else if (c === '"') inQ = true;
      else cur += c;
    }
  }
  out.push(cur);
  return out;
}

function csvEscape(s: string): string {
  if (s == null) return "";
  const needs = /[",\r\n]/.test(s);
  return needs ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsvRow(r: IntakeResult, row: SampleRow): string {
  const vinMatch = r.vin && row.vinSeen ? (r.vin === row.vinSeen.trim().toUpperCase() ? "y" : "n") : "";
  const priceMatch = r.price && row.priceSeen
    ? (digits(r.price) === digits(row.priceSeen) ? "y" : "n")
    : "";
  const cols = [
    row.site, r.inputUrl, r.finalUrl, String(r.redirectHops),
    r.vin, String(r.vinValidated), String(r.vinCandidates), String(r.vinAmbiguous),
    vinMatch, r.priceRaw || r.price, priceMatch, r.miles, r.color, r.title,
    r.method, String(r.blocked), String(r.suspectedBlock), String(r.manualOnly),
    String(r.httpStatus), String(r.latencyMs), r.errors.join(";"),
  ];
  return cols.map(csvEscape).join(",");
}

function digits(s: string): string { return s.replace(/[^0-9]/g, ""); }

const RESULT_HEADERS = [
  "site_input", "input_url", "final_url", "redirect_hops",
  "vin", "vin_validated", "vin_candidates", "vin_ambiguous",
  "vin_matches_sample", "price", "price_matches_sample", "miles", "color", "title",
  "method", "blocked", "suspected_block", "manual_only",
  "http_status", "latency_ms", "errors",
].join(",");

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const nonFlagArgs = argv.filter((a) => !a.startsWith("--"));

  // Single-URL mode.
  if (nonFlagArgs.length === 1) {
    const url = nonFlagArgs[0];
    const { result } = await runLinkDetailed(url, { dryRun });
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  if (!existsSync(SAMPLE_PATH)) {
    console.error(`Sample CSV not found: ${SAMPLE_PATH}`);
    console.error("Create it with columns: site,url,vin_seen,price_seen,miles_seen,notes");
    process.exit(2);
  }

  const text = await readFile(SAMPLE_PATH, "utf8");
  const rows = parseCsv(text);
  console.log(`Loaded ${rows.length} rows from ${path.relative(REPO_ROOT, SAMPLE_PATH)}`);
  console.log(`Dry run: ${dryRun ? "yes (no network)" : "no (will fetch)"}`);

  await mkdir(OUT_DIR, { recursive: true });

  const resultsLines: string[] = [RESULT_HEADERS];
  const lastSeenPerHost = new Map<string, number>();

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const url = row.url.trim();
    if (!url) continue;
    const host = hostnameOf(url);
    const prev = lastSeenPerHost.get(host) ?? 0;
    const wait = Math.max(0, SAME_HOST_SLEEP_MS - (Date.now() - prev));
    if (wait > 0 && !dryRun) await sleep(wait);

    const { result: r, html } = await runLinkDetailed(url, { dryRun });
    lastSeenPerHost.set(host, Date.now());

    const site = row.site || r.site;
    const n = String(i + 1).padStart(2, "0");
    const banner = `[${n}/${rows.length}] ${site} vin=${r.vin || "-"} hops=${r.redirectHops} method=${r.method || "-"} blocked=${r.blocked} status=${r.httpStatus}`;
    console.log(banner);

    resultsLines.push(toCsvRow(r, row));

    if (!dryRun && r.httpStatus > 0) {
      const siteDir = path.join(OUT_DIR, site || r.site || "unknown");
      await mkdir(siteDir, { recursive: true });
      if (html) {
        await writeFile(path.join(siteDir, `${n}.html`), html);
      }
      await writeFile(
        path.join(siteDir, `${n}.json`),
        JSON.stringify({ input: row, result: r }, null, 2),
      );
    }
  }

  const resultsPath = path.join(OUT_DIR, "results.csv");
  await writeFile(resultsPath, resultsLines.join("\n") + "\n");
  console.log(`Wrote ${resultsPath}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
