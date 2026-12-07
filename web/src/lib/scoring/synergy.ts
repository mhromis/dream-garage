// Synergy: v1 supports one mechanic, "three_different_generations"
// (requirement / pass-fail). Returns the first violation found, or ok.

export interface SynergyInput { generation_id: number | null }

export type SynergyResult =
  | { ok: true }
  | { ok: false; violated: string };

export function threeDifferentGenerations(cars: readonly SynergyInput[]): SynergyResult {
  if (cars.length !== 3) return { ok: false, violated: "slots_not_filled" };
  const ids = cars.map((c) => c.generation_id);
  for (const id of ids) if (id == null) return { ok: false, violated: "generation_id_missing" };
  const set = new Set(ids);
  if (set.size === 3) return { ok: true };
  // Find a repeated id to name it in the result.
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      if (ids[i] === ids[j]) return { ok: false, violated: `same_generation:${ids[i]}` };
    }
  }
  return { ok: false, violated: "generation_duplicate" };
}
