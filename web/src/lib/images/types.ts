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

export interface Manifest {
  entries: ManifestEntry[];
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
}
