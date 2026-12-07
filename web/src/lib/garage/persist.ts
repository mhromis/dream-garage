// Server-side read/write for the garage file. The file lives at the
// REPO ROOT under data/garages/garage.json (gitignored), not under
// web/data/. Writes are atomic (temp file + rename).

import "server-only";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

import { REPO_ROOT } from "../paths";

export const GARAGE_DIR = path.join(REPO_ROOT, "data", "garages");
export const GARAGE_FILE = path.join(GARAGE_DIR, "garage.json");

import { emptyGarage, type GarageState } from "./types";
import { emptyField } from "../car/types";

// Fill in fields that older garage.json files predate so the UI
// never crashes reading a stale slot. Idempotent.
function migrateCar(car: Record<string, unknown>): void {
  if (!car.verifiedPrice) car.verifiedPrice = emptyField<number>("marketcheck_pending");
  if (!car.verifiedBy) car.verifiedBy = emptyField<string>("marketcheck_pending");
  if (!car.lastSeen) car.lastSeen = emptyField<string>("marketcheck_pending");
  if (typeof car.priceVerified !== "boolean") car.priceVerified = false;
  if (!car.crashRating) car.crashRating = emptyField<string>("nhtsa_safety_pending");
  if (!Array.isArray(car.recallCampaigns)) car.recallCampaigns = [];
  if (!Array.isArray(car.recallsByName)) car.recallsByName = [];
  if (!Array.isArray(car.errors)) car.errors = [];
}

export function validateGarageState(obj: unknown): { ok: true; state: GarageState } | { ok: false; error: string } {
  if (!obj || typeof obj !== "object") return { ok: false, error: "garage_not_object" };
  const g = obj as Record<string, unknown>;
  const budget = g.budget;
  if (budget !== null && (typeof budget !== "number" || !Number.isFinite(budget) || budget < 0)) {
    return { ok: false, error: "budget_invalid" };
  }
  const slots = g.slots;
  if (!Array.isArray(slots) || slots.length !== 3) return { ok: false, error: "slots_shape" };
  for (const s of slots) {
    if (s === null) continue;
    if (!s || typeof s !== "object") return { ok: false, error: "slot_not_object" };
    const sr = s as Record<string, unknown>;
    if (sr.kind !== "filled") return { ok: false, error: "slot_kind" };
    if (typeof sr.originalInput !== "string") return { ok: false, error: "slot_originalInput" };
    if (!sr.car || typeof sr.car !== "object") return { ok: false, error: "slot_car" };
    const car = sr.car as Record<string, unknown>;
    if (typeof car.vin !== "string") return { ok: false, error: "car_vin" };
    migrateCar(car);
  }
  // challenge and breakdown are optional; pass through when present.
  const ch = g.challenge;
  if (ch !== undefined && ch !== null) {
    if (typeof ch !== "object") return { ok: false, error: "challenge_not_object" };
    const c = ch as Record<string, unknown>;
    if (typeof c.prompt_id !== "string" || typeof c.scoring_version !== "string" || typeof c.opens_at !== "string") {
      return { ok: false, error: "challenge_shape" };
    }
    // challenge.id is optional on disk: a commit-6 challenge has no
    // id until its first Save back-fills it.
    if (c.id !== undefined && typeof c.id !== "string") {
      return { ok: false, error: "challenge_id_shape" };
    }
  }
  const bd = g.breakdown;
  if (bd !== undefined && bd !== null && typeof bd !== "object") {
    return { ok: false, error: "breakdown_shape" };
  }
  return { ok: true, state: obj as GarageState };
}

export async function readGarage(): Promise<GarageState> {
  if (!existsSync(GARAGE_FILE)) return emptyGarage();
  try {
    const raw = await readFile(GARAGE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    const v = validateGarageState(parsed);
    if (!v.ok) return emptyGarage();
    return v.state;
  } catch {
    return emptyGarage();
  }
}

export async function writeGarage(state: GarageState): Promise<void> {
  await mkdir(GARAGE_DIR, { recursive: true });
  const tmp = `${GARAGE_FILE}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, JSON.stringify(state, null, 2));
  await rename(tmp, GARAGE_FILE);
}
