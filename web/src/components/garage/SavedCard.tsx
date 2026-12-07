// Read-only card for /garages/<id>. Mirrors the visible structure of
// the live Card (image panel, title, price, mileage, color, score
// tile with breakdown) but takes a plain CardView and does not expose
// handlers or edits. The live Card requires a Car + patch callbacks,
// which don't apply on the saved page.

"use client";

import { useState } from "react";
import type { CardView } from "@/lib/garage/cardView";
import { BayImagePanel, type BayVariant } from "@/components/design/BayImagePanel";

export function SavedCard({ view, bayIndex }: { view: CardView; bayIndex: number }) {
  const variant: BayVariant = bayIndex % 2 === 0 ? "navy" : "white";
  const bayLabel = `BAY ${String(bayIndex + 1).padStart(2, "0")}`;
  const price = view.listing.find((f) => f.label === "Price");
  const miles = view.listing.find((f) => f.label === "Mileage");
  const color = view.listing.find((f) => f.label === "Color");
  const [open, setOpen] = useState(false);

  return (
    <article
      className="flex flex-col bg-white"
      style={{
        border: "1.5px solid var(--ink)",
        clipPath: "polygon(0 0, calc(100% - 28px) 0, 100% 28px, 100% 100%, 0 100%)",
      }}
    >
      <BayImagePanel variant={variant} bayLabel={bayLabel} input={view.lookup} />
      <div className="flex flex-grow flex-col gap-3 px-[18px] py-4">
        <div>
          <div className="truncate font-[family-name:var(--font-display)] text-[20px] font-bold italic uppercase leading-tight">
            {view.titleLine}
          </div>
          {view.catalog.phaseTag && (
            <div className="mt-0.5 inline-block rounded bg-gray-100 px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[color:var(--ink-muted)]">
              {view.catalog.phaseTag}
            </div>
          )}
          <div className="mt-1 text-[11px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
            {view.catalog.statusLine}
          </div>
        </div>

        <dl className="grid grid-cols-3 gap-2 text-[12px]">
          <div><dt className="text-[10px] uppercase text-[color:var(--ink-muted)]">Price</dt><dd className="font-semibold">{price?.value ?? "—"}</dd></div>
          <div><dt className="text-[10px] uppercase text-[color:var(--ink-muted)]">Mileage</dt><dd>{miles?.value ?? "—"}</dd></div>
          <div><dt className="text-[10px] uppercase text-[color:var(--ink-muted)]">Color</dt><dd>{color?.value ?? "—"}</dd></div>
        </dl>

        {view.scoring && (
          view.scoring.eligible ? (
            <div>
              <button type="button" onClick={() => setOpen((v) => !v)}
                className="inline-flex items-center gap-2 rounded border border-[color:var(--ink)]/30 px-2 py-0.5 text-[11px] uppercase tracking-[0.08em]">
                <span className="font-[family-name:var(--font-display)] text-[14px] font-bold">
                  {(view.scoring.carScore ?? 0).toFixed(1)}
                </span>
                <span className="text-[color:var(--ink-muted)]">car score</span>
                <span>{open ? "−" : "+"}</span>
              </button>
              {open && (
                <table className="mt-1 w-full text-left text-[11px]">
                  <thead>
                    <tr className="text-[10px] uppercase text-[color:var(--ink-muted)]">
                      <th className="py-0.5 pr-2">attribute</th>
                      <th className="pr-2">raw</th>
                      <th className="pr-2">src</th>
                      <th className="pr-2">w</th>
                      <th>score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {view.scoring.attributes.map((a) => (
                      <tr key={a.id} className="border-t border-[color:var(--ink)]/10">
                        <td className="py-0.5 pr-2">{a.id}{a.estimated ? " · est." : ""}</td>
                        <td className="pr-2">{a.raw_value == null ? "—" : String(a.raw_value)}{a.raw_unit ? ` ${a.raw_unit}` : ""}</td>
                        <td className="pr-2">{a.source}</td>
                        <td className="pr-2">{a.weight}</td>
                        <td>{a.attr_score.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ) : (
            <div className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900">
              {view.scoring.ineligibleReasonLabel}
            </div>
          )
        )}
      </div>
    </article>
  );
}
