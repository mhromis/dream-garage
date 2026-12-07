// VIN helpers. 17-character VIN format (ISO 3779) plus the FMVSS 115 check
// digit at position 9 (0-indexed 8). Letters I, O, Q are not valid.

const VIN_RE = /^[A-HJ-NPR-Z0-9]{17}$/;
// Scan-mode: find 17-char VIN-shaped runs inside a larger string.
const VIN_SCAN_RE = /[A-HJ-NPR-Z0-9]{17}/g;

const TRANSLIT: Record<string, number> = {
  A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8,
  J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9,
  S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9,
  "0": 0, "1": 1, "2": 2, "3": 3, "4": 4,
  "5": 5, "6": 6, "7": 7, "8": 8, "9": 9,
};
const WEIGHTS = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];

export function isVinFormat(s: string): boolean {
  return VIN_RE.test(s);
}

export function validateVinCheckDigit(vin: string): boolean {
  if (!isVinFormat(vin)) return false;
  let sum = 0;
  for (let i = 0; i < 17; i++) {
    const n = TRANSLIT[vin[i]];
    if (n === undefined) return false;
    sum += n * WEIGHTS[i];
  }
  const rem = sum % 11;
  const expected = rem === 10 ? "X" : String(rem);
  return vin[8] === expected;
}

export interface VinScanResult {
  valid: string[];      // check-digit passes, in order of first appearance
  invalid: string[];    // format matches but check digit fails
}

export function findVinsInString(s: string): VinScanResult {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  const upper = s.toUpperCase();
  const matches = upper.match(VIN_SCAN_RE) ?? [];
  for (const m of matches) {
    if (seen.has(m)) continue;
    seen.add(m);
    (validateVinCheckDigit(m) ? valid : invalid).push(m);
  }
  return { valid, invalid };
}

// VINs found in free text or URL paths must pass the check digit to be
// trusted. Labeled JSON-LD/__NEXT_DATA__ fields use the raw value.
export function cleanLabeledVin(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const up = raw.trim().toUpperCase().replace(/\s+/g, "");
  return up;
}
