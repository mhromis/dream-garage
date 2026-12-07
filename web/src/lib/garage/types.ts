// Garage state model. Only the budget and filled cars are persisted.
// UI-only states (loading / needsVin / error) are never saved. The
// input field preserves what the user originally typed, so a reload
// can show the same context.

import type { Car } from "../car/types";
import type { Challenge } from "../challenge/newChallenge";
import type { SlotScoredBreakdown } from "./scoreGarage";

export interface FilledSlot {
  kind: "filled";
  originalInput: string;   // the link or VIN the user pasted
  car: Car;
}

export type Slot = null | FilledSlot;

export interface GarageState {
  // Budget is historical and no longer read -- the active prompt's
  // budget is authoritative (D47). Kept as `number | null` for backwards
  // compatibility with old garage.json files; never shown.
  budget: number | null;
  slots: Slot[];                   // length always 3
  challenge?: Challenge | null;
  breakdown?: SlotScoredBreakdown | null;
}

export function emptyGarage(): GarageState {
  return { budget: null, slots: [null, null, null], challenge: null, breakdown: null };
}

export function isFilled(s: Slot): s is FilledSlot {
  return s !== null && s.kind === "filled";
}
