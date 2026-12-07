// Spike 2 helper: reuses intake's fetchWithRedirects to save raw HTML
// for each link in spikes/spike_2/links.txt. Writes under
// outputs/spike-2/<idx>/page.html. The pages come back untouched, so
// the Python extractor in extract_page.py can read them.
//
//   cd web && npx tsx --conditions=react-server ../spikes/spike_2/dump_html.ts
//
// Honors intake's UA and headers; no browser impersonation.

import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fetchWithRedirects } from "../../web/src/lib/intake/fetch";

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]):/, "$1:")), "..", "..");
const LINKS = path.join(REPO, "spikes", "spike_2", "links.txt");
const OUT = path.join(REPO, "outputs", "spike-2");
const DELAY_MS = 2000;

function readLinks(): string[] {
  if (!existsSync(LINKS)) { console.error("no links.txt"); process.exit(1); }
  return readFileSync(LINKS, "utf8").split(/\r?\n/)
    .map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
}

function pad(n: number): string { return String(n).padStart(2, "0"); }

async function main() {
  const links = readLinks();
  console.log(`refetching ${links.length} links via intake fetch`);
  mkdirSync(OUT, { recursive: true });
  for (let i = 0; i < links.length; i++) {
    const idx = i + 1;
    const dir = path.join(OUT, pad(idx));
    mkdirSync(dir, { recursive: true });
    const url = links[i];
    const host = (() => { try { return new URL(url).hostname; } catch { return "?"; } })();
    process.stdout.write(`[${pad(idx)}] ${host}  `);
    const r = await fetchWithRedirects(url);
    writeFileSync(path.join(dir, "page.html"), r.html, { encoding: "utf8" });
    console.log(`status=${r.status} len=${r.html.length} redirects=${r.redirectHops}`);
    if (i < links.length - 1) await new Promise((res) => setTimeout(res, DELAY_MS));
  }
  console.log("done.");
}

main().catch((e) => { console.error("class:", (e as Error).constructor?.name); process.exit(1); });
