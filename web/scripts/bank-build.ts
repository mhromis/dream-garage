// Image-bank builder. Reads data/car-art/wishlist.csv, searches
// Wikimedia Commons per row, downloads the best thumbnail (1600px
// wide) plus up to three alternates, and appends an entry per row to
// data/car-art/manifest.json.
//
// Flags:
//   --dry-run        no downloads, no manifest write; prints the plan
//   --limit=N        cap rows processed per invocation
//
// Rate limit: one API request every two seconds. UA is
// "DreamGarage/0.1 image-bank (personal project)" plus an optional
// contact read from WIKIMEDIA_CONTACT in web/.env.local (nothing is
// hard-coded, and the variable is optional).

import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { readFileSync, existsSync, constants as FS } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  readManifest,
  upsertEntry,
  writeManifest,
  IMAGES_DIR,
  BANK_DIR,
} from "../src/lib/images/manifest";
import type { ManifestEntry } from "../src/lib/images/types";
import { normalizePinTitle } from "../src/lib/images/pinTitle";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..", "..");
const WISHLIST_PATH = path.join(REPO_ROOT, "data", "car-art", "wishlist.csv");

const RATE_LIMIT_MS = 2000;
const THUMBNAIL_WIDTH = 1600;
const MAX_ALTERNATES = 3;
const MIN_WIDTH_HARD = 800;

const BASE_UA = "DreamGarage/0.1 image-bank (personal project)";

// Minimal reader for WIKIMEDIA_CONTACT from web/.env.local. Only the
// one key we care about is pulled; nothing else is logged or echoed.
function loadWikimediaContact(): string {
  const direct = process.env.WIKIMEDIA_CONTACT?.trim();
  if (direct) return direct;
  const envPath = path.join(__dirname, "..", ".env.local");
  if (!existsSync(envPath)) return "";
  try {
    const text = readFileSync(envPath, "utf8");
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*WIKIMEDIA_CONTACT\s*=\s*(.*?)\s*$/.exec(line);
      if (!m) continue;
      let v = m[1];
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
        v = v.slice(1, -1);
      }
      return v.trim();
    }
  } catch {
    // ignore; UA just uses the base string
  }
  return "";
}

function userAgent(): string {
  const contact = loadWikimediaContact();
  return contact ? `${BASE_UA}; ${contact}` : BASE_UA;
}

// -------------------------------------------------------------------- CSV ---

interface WishRow {
  make: string;
  model: string;
  generation: string;
  trim: string;
  yearStart: number;
  yearEnd: number;
  color: string;
  pin: string;        // optional: Wikimedia Commons file URL or "File:..." title
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQuote) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') inQuote = false;
      else cur += c;
    } else {
      if (c === ",") { out.push(cur); cur = ""; }
      else if (c === '"') inQuote = true;
      else cur += c;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

function parseCsv(text: string): WishRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length === 0) return [];
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = (k: string) => headers.indexOf(k);
  const rows: WishRow[] = [];
  const pinIdx = idx("pin");
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const yStart = Number(cols[idx("yearstart")]);
    const yEnd = Number(cols[idx("yearend")]);
    rows.push({
      make: cols[idx("make")] ?? "",
      model: cols[idx("model")] ?? "",
      generation: cols[idx("generation")] ?? "",
      trim: cols[idx("trim")] ?? "",
      yearStart: Number.isFinite(yStart) ? yStart : NaN,
      yearEnd: Number.isFinite(yEnd) ? yEnd : NaN,
      color: cols[idx("color")] ?? "",
      pin: pinIdx >= 0 ? (cols[pinIdx] ?? "") : "",
    });
  }
  return rows;
}

// --------------------------------------------------------------------- id ---

function slugify(parts: (string | number)[]): string {
  return parts
    .map((p) => String(p))
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function entryId(row: WishRow): string {
  return slugify([row.make, row.model, row.generation, row.trim, row.yearStart, row.yearEnd]);
}

function fileBasename(row: WishRow, suffix: string, ext: string): string {
  const base = slugify([row.make, row.model, row.generation, row.trim, suffix]);
  return `${base}.${ext.replace(/^\./, "")}`;
}

// ---------------------------------------------------------- Commons search ---

interface ImageInfo {
  title: string;         // "File:..."
  url: string;           // original file URL
  thumb: string;         // thumbnail URL (iiurlwidth=THUMBNAIL_WIDTH)
  width: number;
  height: number;
  descriptionUrl: string;
  author: string;
  license: string;
  score: number;
  reasons: string[];
}

function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
}

function rankReasons(info: ImageInfo, color: string): string[] {
  const reasons: string[] = [];
  const title = info.title.toLowerCase();
  if (/front[-_ ]?3[\/_]?4|front.?quarter|front-left|front-right/.test(title)) reasons.push("front-three-quarter");
  else if (/\bside\b|profile/.test(title)) reasons.push("side");
  if (color && title.includes(color.toLowerCase())) reasons.push("color-match");
  if (info.width >= THUMBNAIL_WIDTH) reasons.push(`width>=${THUMBNAIL_WIDTH}`);
  else if (info.width >= MIN_WIDTH_HARD) reasons.push(`width>=${MIN_WIDTH_HARD}`);
  return reasons;
}

function scoreOf(reasons: string[]): number {
  let s = 0;
  for (const r of reasons) {
    if (r === "front-three-quarter") s += 5;
    else if (r === "side") s += 3;
    else if (r === "color-match") s += 3;
    else if (r.startsWith("width>=1600")) s += 2;
    else if (r.startsWith("width>=800")) s += 1;
  }
  return s;
}

interface CommonsResp {
  query?: {
    pages?: Record<string, {
      title: string;
      imageinfo?: Array<{
        url: string;
        thumburl?: string;
        thumbwidth?: number;
        thumbheight?: number;
        width: number;
        height: number;
        descriptionurl: string;
        extmetadata?: {
          Artist?: { value?: string };
          LicenseShortName?: { value?: string };
        };
      }>;
    }>;
  };
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchByTitle(title: string, color: string): Promise<ImageInfo | null> {
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.searchParams.set("action", "query");
  api.searchParams.set("format", "json");
  api.searchParams.set("titles", title);
  api.searchParams.set("prop", "imageinfo");
  api.searchParams.set("iiprop", "url|size|extmetadata");
  api.searchParams.set("iiurlwidth", String(THUMBNAIL_WIDTH));
  api.searchParams.set("iiextmetadatafilter", "Artist|LicenseShortName");
  api.searchParams.set("origin", "*");

  const resp = await fetch(api.toString(), {
    headers: { "User-Agent": userAgent(), Accept: "application/json" },
  });
  if (!resp.ok) throw new Error(`commons http ${resp.status}`);
  const data = (await resp.json()) as CommonsResp;
  const pages = data.query?.pages ?? {};
  for (const [key, p] of Object.entries(pages)) {
    if (key === "-1") return null;   // missing title
    const ii = p.imageinfo?.[0];
    if (!ii) continue;
    const author = stripHtml(ii.extmetadata?.Artist?.value ?? "");
    const license = ii.extmetadata?.LicenseShortName?.value ?? "";
    const info: ImageInfo = {
      title: p.title,
      url: ii.url,
      thumb: ii.thumburl ?? ii.url,
      width: ii.width,
      height: ii.height,
      descriptionUrl: ii.descriptionurl,
      author,
      license,
      score: 0,
      reasons: ["pinned"],
    };
    info.reasons.push(...rankReasons(info, color));
    info.score = scoreOf(info.reasons);
    return info;
  }
  return null;
}

async function searchCommons(row: WishRow): Promise<ImageInfo[]> {
  const q = [row.make, row.model, row.generation, row.trim, row.color].filter(Boolean).join(" ");
  const api = new URL("https://commons.wikimedia.org/w/api.php");
  api.searchParams.set("action", "query");
  api.searchParams.set("format", "json");
  api.searchParams.set("generator", "search");
  api.searchParams.set("gsrnamespace", "6");
  api.searchParams.set("gsrsearch", q);
  api.searchParams.set("gsrlimit", "20");
  api.searchParams.set("prop", "imageinfo");
  api.searchParams.set("iiprop", "url|size|extmetadata");
  api.searchParams.set("iiurlwidth", String(THUMBNAIL_WIDTH));
  api.searchParams.set("iiextmetadatafilter", "Artist|LicenseShortName");
  api.searchParams.set("origin", "*");

  const resp = await fetch(api.toString(), {
    headers: { "User-Agent": userAgent(), Accept: "application/json" },
  });
  if (!resp.ok) throw new Error(`commons http ${resp.status}`);
  const data = (await resp.json()) as CommonsResp;
  const pages = data.query?.pages ?? {};
  const out: ImageInfo[] = [];
  for (const p of Object.values(pages)) {
    const ii = p.imageinfo?.[0];
    if (!ii) continue;
    if (ii.width < MIN_WIDTH_HARD) continue;
    const author = stripHtml(ii.extmetadata?.Artist?.value ?? "");
    const license = ii.extmetadata?.LicenseShortName?.value ?? "";
    const info: ImageInfo = {
      title: p.title,
      url: ii.url,
      thumb: ii.thumburl ?? ii.url,
      width: ii.width,
      height: ii.height,
      descriptionUrl: ii.descriptionurl,
      author,
      license,
      score: 0,
      reasons: [],
    };
    info.reasons = rankReasons(info, row.color);
    info.score = scoreOf(info.reasons);
    out.push(info);
  }
  out.sort((a, b) => b.score - a.score || b.width - a.width);
  return out;
}

async function downloadToFile(url: string, dest: string): Promise<void> {
  const resp = await fetch(url, { headers: { "User-Agent": userAgent() } });
  if (!resp.ok) throw new Error(`download http ${resp.status}`);
  const buf = new Uint8Array(await resp.arrayBuffer());
  await writeFile(dest, buf);
}

async function fileExists(p: string): Promise<boolean> {
  try { await access(p, FS.F_OK); return true; } catch { return false; }
}

// --------------------------------------------------------------------- run ---

async function main() {
  const argv = process.argv.slice(2);
  const dryRun = argv.includes("--dry-run");
  const limitFlag = argv.find((a) => a.startsWith("--limit="));
  const limit = limitFlag ? Number(limitFlag.slice("--limit=".length)) : Infinity;

  if (!(await fileExists(WISHLIST_PATH))) {
    console.error(`[bank] wishlist not found: ${WISHLIST_PATH}`);
    console.error(`[bank] see data/car-art/README.md for the CSV shape.`);
    process.exit(1);
  }
  const text = await readFile(WISHLIST_PATH, "utf8");
  const rows = parseCsv(text).filter((r) => r.make && r.model && r.yearStart && r.yearEnd);
  console.log(`[bank] ${rows.length} rows in wishlist; dry-run=${dryRun} limit=${limit}`);

  await mkdir(IMAGES_DIR, { recursive: true });
  await mkdir(BANK_DIR, { recursive: true });

  let manifest = await readManifest();
  let processed = 0;

  for (const row of rows) {
    if (processed >= limit) break;
    processed++;
    const id = entryId(row);
    console.log(`\n[bank] (${processed}) ${id}`);

    let best: ImageInfo | null = null;
    let alternates: ImageInfo[] = [];

    const pinTitle = normalizePinTitle(row.pin);
    if (pinTitle) {
      console.log(`  pinned: ${pinTitle}`);
      try {
        best = await fetchByTitle(pinTitle, row.color);
      } catch (e) {
        console.error(`  pin fetch failed: ${(e as Error).message}`);
      }
      await sleep(RATE_LIMIT_MS);
      if (!best) {
        console.warn(`  pin not found on Commons (silhouette will show)`);
        continue;
      }
    } else {
      let results: ImageInfo[] = [];
      try {
        results = await searchCommons(row);
      } catch (e) {
        console.error(`  search failed: ${(e as Error).message}`);
        continue;
      }
      await sleep(RATE_LIMIT_MS);
      if (results.length === 0) {
        console.warn(`  no Commons results (silhouette will show)`);
        continue;
      }
      best = results[0];
      alternates = results.slice(1, 1 + MAX_ALTERNATES);
    }

    console.log(`  best: ${best.title}`);
    console.log(`        score=${best.score} width=${best.width} reasons=${best.reasons.join(",") || "none"}`);
    for (const a of alternates) {
      console.log(`  alt : ${a.title} (score=${a.score} width=${a.width} reasons=${a.reasons.join(",") || "none"})`);
    }

    if (dryRun) continue;

    const extOf = (u: string) => {
      const q = u.split("?")[0];
      const e = path.extname(q).toLowerCase() || ".jpg";
      return e.replace(/[^.a-z0-9]/g, "");
    };
    const bestFile = fileBasename(row, "primary", extOf(best.thumb));
    const bestDest = path.join(IMAGES_DIR, bestFile);
    try {
      await downloadToFile(best.thumb, bestDest);
      await sleep(RATE_LIMIT_MS);
    } catch (e) {
      console.error(`  download failed: ${(e as Error).message}`);
      continue;
    }

    const altFiles: string[] = [];
    for (let i = 0; i < alternates.length; i++) {
      const a = alternates[i];
      const name = fileBasename(row, `alt-${i + 1}`, extOf(a.thumb));
      const dest = path.join(IMAGES_DIR, name);
      try {
        await downloadToFile(a.thumb, dest);
        altFiles.push(name);
      } catch (e) {
        console.warn(`  alt ${i + 1} failed: ${(e as Error).message}`);
      }
      await sleep(RATE_LIMIT_MS);
    }

    const entry: ManifestEntry = {
      id,
      make: row.make,
      model: row.model,
      generation: row.generation || undefined,
      trim: row.trim || undefined,
      yearStart: row.yearStart,
      yearEnd: row.yearEnd,
      color: row.color || undefined,
      file: bestFile,
      alternates: altFiles.length ? altFiles : undefined,
      source: best.descriptionUrl,
      author: best.author || undefined,
      license: best.license || undefined,
    };
    manifest = upsertEntry(manifest, entry);
    await writeManifest(manifest);
    console.log(`  manifest updated (${entry.file}, ${altFiles.length} alternates)`);
  }

  console.log(`\n[bank] done. processed=${processed}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
