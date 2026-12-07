// Types shared across the intake pipeline (M0 resolve, M1 URL, M2 parse).
// IntakeResult is the single row every method path contributes to.

export type Method = "M1_url" | "M2_html" | "M3_render";

export type SiteKey =
  | "cargurus"
  | "autotrader"
  | "cars-com"
  | "carmax"
  | "carvana"
  | "truecar"
  | "ebay"
  | "facebook"
  | "craigslist"
  | "dealer"
  | "unknown";

export interface VinCandidate {
  // 17 chars when source is labeled; may be raw/invalid when source=labeled.
  vin: string;
  source: "url" | "jsonld" | "nextdata" | "opengraph" | "text";
  // Did it pass ISO-3779 check digit?
  valid: boolean;
  // Labeled fields (vehicleIdentificationNumber, vin) carry a weaker trust
  // requirement: we keep them even if the check digit fails.
  labeled: boolean;
}

export interface ExtractedListing {
  vin: string;              // chosen VIN (preferred candidate), empty if none
  vinCandidates: VinCandidate[];
  vinAmbiguous: boolean;    // >1 distinct validated candidates
  vinValidated: boolean;    // chosen VIN passed check digit
  price: string;            // raw number as string, no currency symbol
  priceRaw: string;         // original string as seen (e.g. "$31,087")
  miles: string;            // raw number as string
  color: string;
  title: string;
  sources: {
    jsonld: boolean;
    opengraph: boolean;
    nextdata: boolean;
  };
}

export interface IntakeResult {
  inputUrl: string;
  finalUrl: string;
  redirectHops: number;
  site: SiteKey;
  httpStatus: number;       // final response status, 0 if no fetch happened
  method: Method | "";      // first method that yielded a valid VIN
  blocked: boolean;         // hard block (challenge AND no data, or 403/429, or manual_only)
  suspectedBlock: boolean;  // soft signal (challenge markers but data was found)
  manualOnly: boolean;      // FB/CL short-circuit
  // Extracted fields (empty strings when missing).
  vin: string;
  vinCandidates: number;
  vinAmbiguous: boolean;
  vinValidated: boolean;
  price: string;
  priceRaw: string;
  miles: string;
  color: string;
  title: string;
  latencyMs: number;
  errors: string[];
}

export function emptyResult(inputUrl: string): IntakeResult {
  return {
    inputUrl,
    finalUrl: inputUrl,
    redirectHops: 0,
    site: "unknown",
    httpStatus: 0,
    method: "",
    blocked: false,
    suspectedBlock: false,
    manualOnly: false,
    vin: "",
    vinCandidates: 0,
    vinAmbiguous: false,
    vinValidated: false,
    price: "",
    priceRaw: "",
    miles: "",
    color: "",
    title: "",
    latencyMs: 0,
    errors: [],
  };
}
