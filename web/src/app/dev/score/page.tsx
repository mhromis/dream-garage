// /dev/score  (dev-only): the full GarageBreakdown JSON + a per-car
// table of every attribute's raw, source, est. flag, weight and score.
// Guarded behind NODE_ENV !== 'production' so a hosted build never
// serves it.

import "server-only";
import { notFound } from "next/navigation";
import { readGarage } from "@/lib/garage/persist";

export default async function DevScorePage() {
  if (process.env.NODE_ENV === "production") return notFound();

  const state = await readGarage();
  const breakdown = state.breakdown ?? null;

  return (
    <main className="mx-auto w-full max-w-[1200px] space-y-6 p-6">
      <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold uppercase">/dev/score</h1>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wider">Challenge</h2>
        <pre className="mt-2 overflow-x-auto rounded bg-gray-50 p-3 text-xs">
          {JSON.stringify(state.challenge ?? null, null, 2)}
        </pre>
      </section>

      {!breakdown ? (
        <p className="text-sm text-gray-600">No breakdown yet. Start a challenge on /.</p>
      ) : (
        <>
          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wider">Totals</h2>
            <pre className="mt-2 overflow-x-auto rounded bg-gray-50 p-3 text-xs">
              {JSON.stringify({
                valid: breakdown.valid,
                garage_total: breakdown.garage_total,
                invalid_reason: breakdown.invalid_reason,
                synergy: breakdown.synergy,
                budget: breakdown.budget,
                snapshot_used_deprecated: breakdown.snapshot_used,
                snapshots_by_slot: breakdown.cars.map((c) => c?.snapshot_used ?? null),
                scoring_version: breakdown.scoring_version,
              }, null, 2)}
            </pre>
          </section>

          {breakdown.cars.map((car, i) => (
            <section key={i} className="rounded border border-gray-300 p-3">
              <h3 className="text-sm font-semibold">Slot {i + 1}</h3>
              {!car ? (
                <p className="mt-1 text-xs text-gray-600">empty or no catalog match</p>
              ) : !car.eligible ? (
                <p className="mt-1 text-xs text-amber-800">
                  ineligible · {car.ineligible_reason}
                </p>
              ) : (
                <>
                  <div className="mt-1 text-xs">
                    car_score <b>{car.car_score.toFixed(1)}</b>
                    {car.estimated_fields.length > 0 && (
                      <span className="ml-2 text-amber-800">est. · {car.estimated_fields.join(", ")}</span>
                    )}
                  </div>
                  <table className="mt-2 w-full text-left text-xs">
                    <thead>
                      <tr className="text-gray-500">
                        <th className="py-1 pr-2">attribute</th>
                        <th className="pr-2">raw</th>
                        <th className="pr-2">source</th>
                        <th className="pr-2">est.</th>
                        <th className="pr-2">weight</th>
                        <th className="pr-2">direction</th>
                        <th className="pr-2">role</th>
                        <th>score</th>
                      </tr>
                    </thead>
                    <tbody>
                      {car.attributes.map((a) => (
                        <tr key={a.id} className="border-t border-gray-100">
                          <td className="py-1 pr-2">{a.id}</td>
                          <td className="pr-2">{a.raw_value == null ? "—" : String(a.raw_value)}{a.raw_unit ? ` ${a.raw_unit}` : ""}</td>
                          <td className="pr-2">{a.source}</td>
                          <td className="pr-2">{a.estimated ? "yes" : ""}</td>
                          <td className="pr-2">{a.weight}</td>
                          <td className="pr-2">{a.direction}</td>
                          <td className="pr-2">{a.role}</td>
                          <td>{a.attr_score.toFixed(1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </section>
          ))}

          <section>
            <h2 className="text-sm font-semibold uppercase tracking-wider">Full JSON</h2>
            <pre className="mt-2 overflow-x-auto rounded bg-gray-50 p-3 text-xs">
              {JSON.stringify(breakdown, null, 2)}
            </pre>
          </section>
        </>
      )}
    </main>
  );
}
