// Marketcheck narrow shape used by the verify flow. We never surface
// the raw response above this layer; that keeps the API key and the
// license-restricted payload out of logs, caches that we might
// commit, and the client bundle.

export type VerifyEndpoint = "active" | "history";

export interface MarketcheckRecord {
  vin: string;
  price: number | null;
  miles: number | null;
  firstSeen: string | null;   // ISO date
  lastSeen: string | null;    // ISO date
  dealerName: string | null;
  listingUrl: string | null;
  sourceHost: string | null;  // host of listingUrl, when present
  exteriorColor?: string | null;  // absent in records cached before colors were kept
  endpoint: VerifyEndpoint;
}

export interface VerifyResult {
  vin: string;
  endpoint: VerifyEndpoint | null;
  record: MarketcheckRecord | null;  // null when neither endpoint returned a match
  listingInactive: boolean;          // true when only history (never active) has it
  cached: boolean;                   // whether this answer came from disk
}
