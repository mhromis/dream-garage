// Image-bank types. The manifest at data/car-art/manifest.json is the
// source of truth for which images exist and how to pick one for a
// given listing. Entries are committed; the image files themselves
// live under data/car-art/images/ and are gitignored.

export interface ManifestEntry {
  id: string;                 // kebab-case slug, unique per entry
  make: string;               // display-case make
  model: string;              // display-case model
  generation?: string;        // optional, display-only
  trim?: string;              // optional, matched case-insensitive
  yearStart: number;          // inclusive
  yearEnd: number;            // inclusive
  color?: string;             // optional preferred color for primary file
  file: string;               // basename under data/car-art/images/
  alternates?: string[];      // additional basenames in the same entry
  source?: string;            // URL back to the source (Wikimedia Commons)
  author?: string;            // attribution
  license?: string;           // e.g. "CC BY-SA 4.0"
}

// A carimage pin: for one catalog variant, request this carimage
// vehicle instead of resolving year/make/model. Used when carimage
// carries the right body under another model name or year (the 2003
// Passat W8 wagon is "passat-variant", nearest year 2001). A pin
// overrides the body-mismatch silhouette for its variant only. No
// file: render bytes are never stored (D42).
export interface CarimagePin {
  id: string;
  variantId: number;          // catalog variants.id
  make: string;               // carimage make slug
  model: string;              // carimage model slug
  year: number;               // carimage model year to request
  view?: string;              // default front-3-4
  resolution?: "small" | "medium" | "hd" | "2k";  // default: w=800
  note: string;               // why this pin exists
}

export interface Manifest {
  entries: ManifestEntry[];
  carimagePins?: CarimagePin[];
}

export type LookupMiss = { kind: "miss"; body: string | null; color: string | null };
export type LookupHit = {
  kind: "hit";
  entry: ManifestEntry;
  file: string;               // basename to serve under /car-art/<file>
  colorMatched: boolean;
  trimMatched: boolean;
};
export type LookupResult = LookupHit | LookupMiss;

export interface LookupInput {
  year: number | null;
  make: string | null;
  model: string | null;
  trim?: string | null;
  color?: string | null;
  bodyStyle?: string | null;
  variantId?: number | null;  // catalog variant, for carimage pins
}
