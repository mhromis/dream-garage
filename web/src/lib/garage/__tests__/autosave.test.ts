import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAutosaver, saveKey } from "../autosave";
import type { GarageState } from "../types";

const base: GarageState = { budget: 50000, slots: [null, null, null] };

describe("autosave", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("saveKey ignores the server-computed breakdown", () => {
    const withBd = { ...base, breakdown: { cars: [] } } as unknown as GarageState;
    expect(saveKey(withBd)).toBe(saveKey(base));
  });

  it("does not save the state it just loaded", async () => {
    const save = vi.fn(async () => true);
    const a = createAutosaver(save, 500);
    a.markSaved(base);
    a.schedule({ ...base });
    await vi.runAllTimersAsync();
    expect(save).not.toHaveBeenCalled();
  });

  it("debounces a burst of changes into one save", async () => {
    const save = vi.fn(async () => true);
    const a = createAutosaver(save, 500);
    a.markSaved(base);
    for (const b of [1, 2, 3, 4]) { a.schedule({ ...base, budget: b }); await vi.advanceTimersByTimeAsync(100); }
    await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ ...base, budget: 4 });
  });

  it("merging the PUT response's breakdown does not save again (the loop)", async () => {
    const save = vi.fn(async () => true);
    const a = createAutosaver(save, 500);
    a.markSaved(base);
    const edited = { ...base, budget: 60000 };
    a.schedule(edited);
    await vi.runAllTimersAsync();
    // The store merges the breakdown and re-renders 50 times.
    for (let i = 0; i < 50; i++) {
      a.schedule({ ...edited, breakdown: { cars: [i] } } as unknown as GarageState);
      await vi.runAllTimersAsync();
    }
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("a failed save is retried on the next schedule of the same state", async () => {
    const save = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
    const a = createAutosaver(save, 500);
    a.markSaved(base);
    const edited = { ...base, budget: 1 };
    a.schedule(edited); await vi.runAllTimersAsync();
    a.schedule(edited); await vi.runAllTimersAsync();
    a.schedule(edited); await vi.runAllTimersAsync();
    expect(save).toHaveBeenCalledTimes(2);
  });
});
