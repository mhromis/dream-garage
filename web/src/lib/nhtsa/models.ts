// NHTSA model list. Used for the recall-name fallback: when
// recallsByVehicle returns zero for the decoded model name, we fall
// back to the model list entries for that (make, year) and union
// campaigns across every attempted name. Cached 7 days.

import "server-only";
import { cachedJson, TTL_7D_SEC } from "../http/cachedFetch";

const BASE = "https://vpic.nhtsa.dot.gov/api";

export interface ModelRow {
  Make_Name: string;
  Model_Name: string;
  [k: string]: unknown;
}

export async function modelsForMakeYear(make: string, year: number | string): Promise<string[]> {
  const key = `${make}__${year}`.toUpperCase();
  return cachedJson<string[]>({
    provider: "nhtsa-models",
    key,
    ttlSec: TTL_7D_SEC,
    fetchFn: async () => {
      const url = `${BASE}/vehicles/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelYear/${encodeURIComponent(String(year))}?format=json`;
      const resp = await fetch(url, { method: "GET" });
      if (!resp.ok) throw new Error(`nhtsa models http ${resp.status}`);
      const body = (await resp.json()) as { Results?: ModelRow[] };
      const names = (body.Results ?? []).map((r) => r.Model_Name).filter((s): s is string => !!s);
      return [...new Set(names.map((s) => s.toUpperCase()))];
    },
  });
}
