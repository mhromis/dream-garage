// Debounced garage autosave that only saves real changes. The key is
// the persisted state without the server-computed breakdown, so merging
// a PUT response's breakdown back into state never triggers another
// save (that feedback loop sent a PUT every 500ms, 1,000+ per session).

import type { GarageState } from "./types";

export function saveKey(state: GarageState): string {
  return JSON.stringify({ ...state, breakdown: null });
}

export interface Autosaver {
  // Mark a state as already persisted (initial load) without saving.
  markSaved(state: GarageState): void;
  // Save after delayMs unless a newer schedule() replaces it. No-op
  // when the state matches the last saved one.
  schedule(state: GarageState): void;
  cancel(): void;
}

export function createAutosaver(
  save: (state: GarageState) => Promise<boolean>,   // resolves true when persisted
  delayMs: number,
): Autosaver {
  let lastKey: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => { if (timer) { clearTimeout(timer); timer = null; } };
  return {
    markSaved(state) { lastKey = saveKey(state); },
    schedule(state) {
      cancel();
      const key = saveKey(state);
      if (key === lastKey) return;
      timer = setTimeout(() => {
        timer = null;
        save(state).then((ok) => { if (ok) lastKey = key; }, () => {});
      }, delayMs);
    },
    cancel,
  };
}
