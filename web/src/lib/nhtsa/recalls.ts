// NHTSA recallsByVehicle. HTTP 400 with body {"Count":0,...} means
// "no recalls for this model-year", not an error (the Spike 0 results
// doc documents this). Cached 7 days.

import "server-only";
import { cachedJson, TTL_7D_SEC } from "../http/cachedFetch";

const BASE = "https://api.nhtsa.gov";

export interface RecallEntry {
  NHTSACampaignNumber: string;
  [key: string]: unknown;
}

export interface RecallsResponse {
  Count: number;
  results: RecallEntry[];
}

export async function recallsByVehicle(make: string, model: string, modelYear: number | string): Promise<RecallsResponse> {
  const key = `${make}__${model}__${modelYear}`.toUpperCase();
  return cachedJson<RecallsResponse>({
    provider: "nhtsa-recalls",
    key,
    ttlSec: TTL_7D_SEC,
    fetchFn: async () => {
      const url = `${BASE}/recalls/recallsByVehicle?make=${encodeURIComponent(make)}&model=${encodeURIComponent(model)}&modelYear=${encodeURIComponent(String(modelYear))}`;
      const resp = await fetch(url, { method: "GET" });
      // Parse body regardless of status; 400 with Count:0 is "no recalls".
      let body: RecallsResponse;
      try {
        body = (await resp.json()) as RecallsResponse;
      } catch {
        if (resp.status >= 500) throw new Error(`nhtsa recalls http ${resp.status}`);
        return { Count: 0, results: [] };
      }
      if (resp.status >= 500) throw new Error(`nhtsa recalls http ${resp.status}`);
      return { Count: body.Count ?? 0, results: body.results ?? [] };
    },
  });
}
