// NHTSA vPIC single-VIN decode. Free, no key. Cached indefinitely per VIN
// because a decoded VIN does not change over time.

import "server-only";
import { cachedJson, TTL_INDEFINITE } from "../http/cachedFetch";

const BASE = "https://vpic.nhtsa.dot.gov/api";

export interface VpicRow {
  Variable: string;
  Value: string | null;
  ValueId: string | null;
  VariableId: number;
}

export interface VpicDecodeResponse {
  Count: number;
  Message: string;
  Results: VpicRow[];
}

export async function decodeVin(vin: string): Promise<VpicDecodeResponse> {
  return cachedJson<VpicDecodeResponse>({
    provider: "nhtsa-decode",
    key: vin.toUpperCase(),
    ttlSec: TTL_INDEFINITE,
    fetchFn: async () => {
      const url = `${BASE}/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`;
      const resp = await fetch(url, { method: "GET" });
      if (!resp.ok) throw new Error(`nhtsa decode http ${resp.status}`);
      return (await resp.json()) as VpicDecodeResponse;
    },
  });
}

// Pull named variables out of the one-row response.
export function pick(decode: VpicDecodeResponse, variable: string): string {
  const row = decode.Results?.[0] as unknown as Record<string, unknown> | undefined;
  if (!row) return "";
  const v = row[variable];
  return typeof v === "string" ? v : "";
}

export interface DecodedCar {
  vin: string;
  year: number | null;
  make: string;
  model: string;
  trim: string;
  bodyStyle: string;
  engine: string;
  horsepower: number | null;
  drivetrain: string;
  transmission: string;
  displacementL: number | null;
  cylinders: number | null;
  errorCode: string;
  errorText: string;
}

function parseNumber(s: string): number | null {
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function normalizeDecode(vin: string, decode: VpicDecodeResponse): DecodedCar {
  return {
    vin: vin.toUpperCase(),
    year: parseNumber(pick(decode, "ModelYear")),
    make: pick(decode, "Make"),
    model: pick(decode, "Model"),
    trim: pick(decode, "Trim") || pick(decode, "Series"),
    bodyStyle: pick(decode, "BodyClass"),
    engine: [pick(decode, "EngineModel"), pick(decode, "EngineConfiguration")].filter(Boolean).join(" ").trim(),
    horsepower: parseNumber(pick(decode, "EngineHP")),
    drivetrain: pick(decode, "DriveType"),
    transmission: [pick(decode, "TransmissionStyle"), pick(decode, "TransmissionSpeeds")].filter(Boolean).join(" ").trim(),
    displacementL: parseNumber(pick(decode, "DisplacementL")),
    cylinders: parseNumber(pick(decode, "EngineCylinders")),
    errorCode: pick(decode, "ErrorCode"),
    errorText: pick(decode, "ErrorText"),
  };
}
