import { describe, expect, it, vi } from "vitest";
import { refreshStaleSlots } from "../refreshCatalog";
import type { Car } from "../../car/types";
import type { CatalogRead } from "../../catalog/types";
import type { Slot } from "../types";

function car(vin: string, kind: "miss" | "hit" | null): Car {
  const f = (value: unknown) => ({ value, source: "s", verified: false });
  const c = { vin, trim: f("W8 4Motion") } as unknown as Car;
  if (kind === "miss") c.catalog = { read_at: "2026-12-06T00:00:00Z", variant_id: null, generation_id: null, read: { kind: "miss", vin_pattern: "X" }, commonness: null };
  if (kind === "hit") c.catalog = { read_at: "x", variant_id: 1, generation_id: 1, read: { kind: "hit" } as unknown as CatalogRead, commonness: null };
  return c;
}
const filled = (c: Car): Slot => ({ kind: "filled", originalInput: "u", car: c });

const HIT = {
  kind: "hit",
  generation: { id: 60, make: "VOLKSWAGEN", model_family: "Passat", generation_code: "B5" },
  variant: { id: 62, year: 2003, trim: "W8 4Motion", horsepower: 270 },
} as unknown as CatalogRead;

const NOW = () => new Date("2026-12-07T12:00:00Z");

describe("refreshStaleSlots", () => {
  it("upgrades a stale miss to a hit (Passat W8 after its catalog entry was written)", async () => {
    const lookup = vi.fn(async () => HIT);
    const commonness = vi.fn(async () => null);
    const slots = [filled(car("WVWZK63BX3E571620", "miss")), null, null];
    const r = await refreshStaleSlots(slots, { lookup, commonness, now: NOW });
    expect(r.refreshed).toEqual([0]);
    expect(lookup).toHaveBeenCalledWith("WVWZK63BX3E571620", "W8 4Motion");
    const c = (r.slots[0] as Extract<Slot, { kind: "filled" }>).car;
    expect(c.catalog).toEqual({
      read_at: "2026-12-07T12:00:00.000Z", variant_id: 62, generation_id: 60, read: HIT, commonness: null,
    });
    expect(commonness).toHaveBeenCalledTimes(1);
  });

  it("leaves hits, legacy slots without a catalog block, and still-misses alone", async () => {
    const lookup = vi.fn(async (): Promise<CatalogRead> => ({ kind: "miss", vin_pattern: "X" }));
    const slots = [filled(car("A".repeat(17), "hit")), filled(car("B".repeat(17), null)), filled(car("C".repeat(17), "miss"))];
    const r = await refreshStaleSlots(slots, { lookup, commonness: async () => null });
    expect(lookup).toHaveBeenCalledTimes(1);           // only the miss is re-read
    expect(r.refreshed).toEqual([]);
    expect(r.slots).toEqual(slots);
  });

  it("a lookup error keeps the slot as it was", async () => {
    const slots = [filled(car("A".repeat(17), "miss")), null, null];
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = await refreshStaleSlots(slots, { lookup: async () => { throw new Error("supabase down"); }, commonness: async () => null });
    expect(r.refreshed).toEqual([]);
    expect(r.slots[0]).toBe(slots[0]);
    warn.mockRestore();
  });
});
