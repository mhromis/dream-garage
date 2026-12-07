// Client-side garage store. Loads from /api/garage once on mount,
// debounces writes (500ms) back to /api/garage via PUT, only when the
// persisted state actually changed (autosave.ts). UI-only slot
// states (loading / needsVin / error) live only in the component tree,
// never in this persisted state.

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Car } from "../car/types";
import type { GarageState, FilledSlot } from "./types";
import { emptyGarage, isFilled } from "./types";
import { collectExistingVins } from "./format";
import { createAutosaver, type Autosaver } from "./autosave";

export interface IntakeApiResponse {
  car?: Car;
  needsVin?: boolean;
  link?: string;
  errors: string[];
}

const DEBOUNCE_MS = 500;

export function useGarage() {
  const [state, setState] = useState<GarageState>(emptyGarage());
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string>("");
  const [scoringError, setScoringError] = useState<string | null>(null);
  const saver = useRef<Autosaver | null>(null);

  // Initial load.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/garage", { cache: "no-store" });
        if (!r.ok) throw new Error(`http ${r.status}`);
        const parsed = await r.json() as GarageState;
        if (!cancelled) {
          setState(parsed);
          autosaver().markSaved(parsed);
          setLoaded(true);
        }
      } catch (e) {
        if (!cancelled) {
          setLoadError(`garage.json wasn't readable: ${(e as Error).message}. Starting empty.`);
          setLoaded(true);
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // The saver PUTs the state; the response carries the fresh breakdown
  // (computed server-side), merged back so the UI shows scores without
  // another round-trip. The merge does not change the save key, so it
  // does not trigger another save.
  function autosaver(): Autosaver {
    if (!saver.current) {
      saver.current = createAutosaver(async (s) => {
        try {
          const r = await fetch("/api/garage", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ ...s, breakdown: null }),
          });
          const body = await r.json().catch(() => null);
          if (!r.ok) {
            const err = (body && typeof body === "object" && "scoring_error" in body
              ? String((body as { scoring_error: unknown }).scoring_error)
              : `http ${r.status}`);
            // Keep the previous breakdown; surface the error so the UI
            // shows "scoring failed: <msg>" instead of flipping to
            // "no challenge yet".
            setScoringError(err);
            return false;
          }
          setScoringError(null);
          if (body && "breakdown" in body) {
            setState((cur) => ({ ...cur, breakdown: (body as { breakdown: GarageState["breakdown"] }).breakdown }));
          }
          return true;
        } catch (e) {
          setScoringError((e as Error).message || "network_error");
          return false;
        }
      }, DEBOUNCE_MS);
    }
    return saver.current;
  }

  useEffect(() => {
    if (!loaded) return;
    autosaver().schedule(state);
  });

  useEffect(() => () => saver.current?.cancel(), []);

  const setBudget = useCallback((n: number | null) => {
    setState((s) => ({ ...s, budget: n }));
  }, []);

  const setChallenge = useCallback((challenge: GarageState["challenge"] | null) => {
    setState((s) => ({ ...s, challenge: challenge ?? null, breakdown: null }));
  }, []);

  const setSlot = useCallback((i: number, slot: FilledSlot | null) => {
    setState((s) => {
      const slots = s.slots.slice();
      slots[i] = slot;
      return { ...s, slots };
    });
  }, []);

  const clearSlot = useCallback((i: number) => setSlot(i, null), [setSlot]);

  const patchSlotCar = useCallback((i: number, patch: Partial<Car>) => {
    setState((s) => {
      const slot = s.slots[i];
      if (!isFilled(slot)) return s;
      const nextCar = { ...slot.car, ...patch };
      const slots = s.slots.slice();
      slots[i] = { ...slot, car: nextCar };
      return { ...s, slots };
    });
  }, []);

  // Submit a link or a VIN to /api/intake. On "needsVin", returns the
  // info the UI needs to transition to the VIN-prompt state. On
  // success, writes the slot to persisted state. Rejects if the
  // returned VIN duplicates one in another slot.
  const submitSlot = useCallback(async (
    i: number,
    input: string,
    vinOverride?: string,
  ): Promise<IntakeApiResponse & { duplicateOf?: number }> => {
    const r = await fetch("/api/intake", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ input, vin: vinOverride }),
    });
    if (!r.ok) {
      const body = (await r.json().catch(() => ({ errors: [`http ${r.status}`] }))) as IntakeApiResponse;
      return body;
    }
    const body = (await r.json()) as IntakeApiResponse;
    if (body.car) {
      const existing = collectExistingVins(state.slots, i);
      const incoming = body.car.vin.toUpperCase();
      if (existing.has(incoming)) {
        const dupIdx = state.slots.findIndex((s, idx) => idx !== i && isFilled(s) && s.car.vin.toUpperCase() === incoming);
        return { ...body, errors: ["duplicate_vin", ...body.errors], duplicateOf: dupIdx };
      }
      setSlot(i, { kind: "filled", originalInput: input, car: body.car });
    }
    return body;
  }, [state.slots, setSlot]);

  return { state, loaded, loadError, scoringError, setBudget, setChallenge, submitSlot, clearSlot, patchSlotCar };
}
