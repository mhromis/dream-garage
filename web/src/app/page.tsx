// Dream Garage: three slots on one screen. v0.1 design pass (commit
// 5a): livery band, wordmark and cadence chips frame the page. The
// Budget and Slot visuals are still the pre-design placeholders; they
// get the livery treatment in later commits.

"use client";

import { Slot } from "@/components/garage/Slot";
import { GarageHeader } from "@/components/garage/GarageHeader";
import { NavTabs } from "@/components/nav/NavTabs";
import { LiveryBand } from "@/components/design/LiveryBand";
import { Wordmark } from "@/components/design/Wordmark";
import { CadenceChips } from "@/components/design/CadenceChips";
import { LiverySwitcher } from "@/components/design/LiverySwitcher";
import { useGarage } from "@/lib/garage/store";

export default function Home() {
  const { state, loaded, loadError, scoringError, setChallenge, submitSlot, clearSlot, patchSlotCar } = useGarage();
  const anyUnverifiedPrice = state.slots.some((s) =>
    s && s.kind === "filled" && s.car.price?.value != null && !s.car.priceVerified,
  );

  return (
    <>
      <LiveryBand />
      <main className="mx-auto w-full max-w-[1280px] space-y-6 px-6 py-6 md:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Wordmark />
          <div className="flex flex-wrap items-center gap-2">
            <NavTabs current="garage" />
            <CadenceChips />
            <LiverySwitcher />
          </div>
        </div>

        {!loaded ? (
          <p className="text-sm text-[color:var(--ink-muted)]">Loading garage...</p>
        ) : (
          <>
            <GarageHeader
              challenge={state.challenge ?? null}
              breakdown={state.breakdown ?? null}
              anyUnverifiedPrice={anyUnverifiedPrice}
              filledSlots={state.slots.filter((s) => s && s.kind === "filled").length}
              onStartChallenge={setChallenge}
              scoringError={scoringError}
            />

            {loadError && (
              <div className="rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                {loadError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
              {state.slots.map((slot, i) => (
                <Slot
                  key={i} index={i} slot={slot}
                  submit={submitSlot} clear={clearSlot} patchCar={patchSlotCar}
                  scoring={state.breakdown?.cars[i] ?? null}
                />
              ))}
            </div>
          </>
        )}
      </main>
    </>
  );
}
