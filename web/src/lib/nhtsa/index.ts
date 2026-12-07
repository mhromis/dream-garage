// NHTSA orchestration. Decode by VIN, then query recalls for the
// decoded model-year. If the decoded model name returns recalls, those
// are the final set. If the decoded name returns zero AND is a known
// NHTSA model-list entry for that year/make, the answer is zero: no
// fallback. Otherwise we probe alternates, but a fallback candidate
// must contain the decoded model name or vice versa (so Cayman does
// not pick up Cayenne/Boxster/911 campaigns), capped at 4 extra
// attempts, and UNION their results. This matches the Spike 0 results
// doc's proposal to avoid under-reporting for split-vocabulary names
// (e.g. decoded "MX-5" needing "MIATA MX-5") while refusing to leak
// recalls from other models of the same make.

import "server-only";
import { decodeVin, normalizeDecode, type DecodedCar } from "./decode";
import { recallsByVehicle, type RecallEntry } from "./recalls";
import { modelsForMakeYear } from "./models";

export interface NhtsaResult {
  decoded: DecodedCar;
  recallCount: number;
  recallCampaigns: string[];
  recallNamesAttempted: string[];
  modelNameHits: string[];
  // Per-name breakdown for debugging / display: every name actually queried
  // and the campaign numbers returned for that name.
  recallsByName: { name: string; campaigns: string[] }[];
}

function tokensOf(name: string): string[] {
  return name
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter((t) => t.length >= 3);
}

const MAX_FALLBACK_ATTEMPTS = 4;

async function queryOne(make: string, name: string, year: number): Promise<{ campaigns: string[]; entries: RecallEntry[] }> {
  const r = await recallsByVehicle(make, name, year);
  const campaigns: string[] = [];
  for (const entry of r.results) {
    const cid = entry.NHTSACampaignNumber;
    if (cid && !campaigns.includes(cid)) campaigns.push(cid);
  }
  return { campaigns, entries: r.results };
}

export async function getNhtsa(vin: string, pageModelHint?: string): Promise<NhtsaResult> {
  const raw = await decodeVin(vin);
  const decoded = normalizeDecode(vin, raw);

  const empty: NhtsaResult = {
    decoded,
    recallCount: 0,
    recallCampaigns: [],
    recallNamesAttempted: [],
    modelNameHits: [],
    recallsByName: [],
  };

  if (!decoded.year || !decoded.make || !decoded.model) return empty;

  // 1) Decoded name first. If it returns anything, stop here.
  const decodedUpper = decoded.model.trim().toUpperCase();
  const attempted: string[] = [decodedUpper];
  const recallsByName: { name: string; campaigns: string[] }[] = [];
  let firstEntries: RecallEntry[] = [];
  try {
    const first = await queryOne(decoded.make, decodedUpper, decoded.year);
    recallsByName.push({ name: decodedUpper, campaigns: first.campaigns });
    if (first.campaigns.length > 0) {
      return {
        decoded,
        recallCount: first.campaigns.length,
        recallCampaigns: first.campaigns,
        recallNamesAttempted: attempted,
        modelNameHits: [decodedUpper],
        recallsByName,
      };
    }
    firstEntries = first.entries;
  } catch {
    recallsByName.push({ name: decodedUpper, campaigns: [] });
  }

  // 2) Zero so far. Pull NHTSA's model list for this (make, year).
  let modelList: string[] = [];
  try {
    modelList = await modelsForMakeYear(decoded.make, decoded.year);
  } catch {
    // ignore
  }
  const modelListUpper = modelList.map((m) => m.trim().toUpperCase());

  // If the decoded name is itself in NHTSA's model list and returned
  // zero, the answer is zero. Do not probe other models of the same
  // make (that would surface Cayenne campaigns for a Cayman, etc.).
  if (modelListUpper.includes(decodedUpper)) {
    return {
      decoded,
      recallCount: 0,
      recallCampaigns: [],
      recallNamesAttempted: attempted,
      modelNameHits: [],
      recallsByName,
    };
  }

  // Otherwise, build fallback candidates that overlap with the decoded
  // model name (one contains the other).
  const fallbacks: string[] = [];
  const overlapsDecoded = (u: string): boolean =>
    u.includes(decodedUpper) || decodedUpper.includes(u);
  const push = (s: string) => {
    const u = s.trim().toUpperCase();
    if (!u || u === decodedUpper || fallbacks.includes(u)) return;
    if (!overlapsDecoded(u)) return;
    fallbacks.push(u);
  };
  for (const m of modelListUpper) push(m);
  if (pageModelHint) for (const t of tokensOf(pageModelHint)) push(t);
  if (decoded.trim) for (const t of tokensOf(decoded.trim)) push(t);

  const campaignSet = new Map<string, RecallEntry>();
  for (const entry of firstEntries) {
    const cid = entry.NHTSACampaignNumber;
    if (cid) campaignSet.set(cid, entry);
  }
  const nameHits: string[] = [];

  for (const name of fallbacks.slice(0, MAX_FALLBACK_ATTEMPTS)) {
    attempted.push(name);
    try {
      const r = await queryOne(decoded.make, name, decoded.year);
      recallsByName.push({ name, campaigns: r.campaigns });
      if (r.campaigns.length > 0) {
        nameHits.push(name);
        for (const entry of r.entries) {
          const cid = entry.NHTSACampaignNumber;
          if (cid && !campaignSet.has(cid)) campaignSet.set(cid, entry);
        }
      }
    } catch {
      recallsByName.push({ name, campaigns: [] });
    }
  }

  return {
    decoded,
    recallCount: campaignSet.size,
    recallCampaigns: [...campaignSet.keys()],
    recallNamesAttempted: attempted,
    modelNameHits: nameHits,
    recallsByName,
  };
}
