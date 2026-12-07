// Input validators for the intake route. Extracted from the route file
// so they can be unit-tested without spinning up Next.

export const MAX_INPUT_LEN = 2048;
export const MAX_VIN_LEN = 17;
export const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;

export function isForbiddenHost(host: string): boolean {
  const h = host.toLowerCase();
  if (!h) return true;
  if (h === "localhost") return true;
  if (h.endsWith(".localhost")) return true;
  if (h === "0.0.0.0") return true;
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const a = Number(v4[1]), b = Number(v4[2]);
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 0) return true;
    if (a >= 224) return true;
  }
  if (h === "::1" || h === "[::1]") return true;
  if (h.startsWith("fe80:") || h.startsWith("[fe80:")) return true;
  if (h.startsWith("fc") || h.startsWith("[fc") || h.startsWith("fd") || h.startsWith("[fd")) return true;
  return false;
}

export type ValidateResult = { ok: true } | { ok: false; error: string };

export function validateInput(input: unknown): ValidateResult {
  if (typeof input !== "string") return { ok: false, error: "input_not_string" };
  if (!input.trim()) return { ok: false, error: "input_empty" };
  if (input.length > MAX_INPUT_LEN) return { ok: false, error: "input_too_long" };

  const trimmed = input.trim();
  const upper = trimmed.toUpperCase();
  if (VIN_RE.test(upper)) return { ok: true };

  let u: URL;
  try { u = new URL(trimmed); }
  catch { return { ok: false, error: "input_not_url_or_vin" }; }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    return { ok: false, error: "input_protocol_not_allowed" };
  }
  if (isForbiddenHost(u.hostname)) {
    return { ok: false, error: "input_host_not_allowed" };
  }
  return { ok: true };
}

export type VinResult =
  | { ok: true; vin: string }
  | { ok: false; error: string };

export function validateVin(vin: unknown): VinResult {
  if (vin === undefined || vin === null || vin === "") return { ok: true, vin: "" };
  if (typeof vin !== "string") return { ok: false, error: "vin_not_string" };
  if (vin.length > MAX_VIN_LEN) return { ok: false, error: "vin_too_long" };
  const u = vin.trim().toUpperCase();
  if (!VIN_RE.test(u)) return { ok: false, error: "vin_format" };
  return { ok: true, vin: u };
}
