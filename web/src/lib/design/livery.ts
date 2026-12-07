// Livery setting: three stripe sets (D40). The active livery is a
// single CSS data attribute on <html>; tokens --s1/--s2/--s3 flip in
// globals.css. Persisted per-browser in localStorage.

export const LIVERIES = ["martini", "m-stripe", "le-mans-gt"] as const;
export type Livery = (typeof LIVERIES)[number];

export const LIVERY_LABELS: Record<Livery, string> = {
  martini: "Martini",
  "m-stripe": "M Stripe",
  "le-mans-gt": "Le Mans GT",
};

export const DEFAULT_LIVERY: Livery = "martini";
export const LIVERY_STORAGE_KEY = "dg.livery";

export function isLivery(v: unknown): v is Livery {
  return typeof v === "string" && (LIVERIES as readonly string[]).includes(v);
}
