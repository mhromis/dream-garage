// Spike 3: fetch any Autotrader listing HTML we don't already have
// cached from Spike 2. Reuses intake's fetchWithRedirects (Node undici
// clears Autotrader's TLS filter where Python requests cannot).
//
//   cd web && npx tsx --conditions=react-server ../spikes/spike_3/fetch_new.ts
//
// Honors intake's UA; no browser impersonation. Saves to
// outputs/spike-3/pages/<slug>.html. Logs host + status only.

import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fetchWithRedirects } from "../../web/src/lib/intake/fetch";

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]):/, "$1:")), "..", "..");
const OUT = path.join(REPO, "outputs", "spike-3", "pages");

// Only fetch the listing(s) not already in Spike 2 outputs.
const NEW_LINKS: string[] = [
  "https://www.autotrader.com/cars-for-sale/vehicle/700000001",
];

function slugOf(url: string): string {
  const m = url.match(/\/vehicle\/(\d+)/);
  return m ? m[1] : Buffer.from(url).toString("hex").slice(0, 10);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  for (const url of NEW_LINKS) {
    const out = path.join(OUT, `${slugOf(url)}.html`);
    if (existsSync(out)) {
      console.log(`${slugOf(url)}  cached, skipping`);
      continue;
    }
    const host = (() => { try { return new URL(url).hostname; } catch { return "?"; } })();
    process.stdout.write(`${slugOf(url)} ${host}  `);
    const r = await fetchWithRedirects(url);
    writeFileSync(out, r.html, { encoding: "utf8" });
    console.log(`status=${r.status} len=${r.html.length} redirects=${r.redirectHops}`);
  }
}

main().catch((e) => { console.error("class:", (e as Error).constructor?.name); process.exit(1); });
