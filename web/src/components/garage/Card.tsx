// Filled slot card (D40 design pass). Renders ONLY from a CardView
// plus the raw Car (for the Verify flow). Layout mirrors the mock in
// docs/design/livery-reference.html:
//   - 170px image panel with bay label, diagonal livery stripes and
//     silhouette (odd bays navy/light car, even bays white/dark car)
//   - header: "{year} {make}" eyebrow / "{model} {trim}" display italic
//     (wraps to two lines) / generation and phase chips / class badge
//     only when a tier is known
//   - stat tiles: HP, miles, gearbox; a tile with no value is hidden (CardView.tiles; catalog
//     variant first on a hit)
//   - footer rule, price (display italic) or a muted "No price yet"
//     line, one Verify status label + verify button
//   - Details accordion with every field from the CardView, so the
//     source chips and recall-query detail stay available without
//     cluttering the main card.

"use client";

import { useCallback, useState } from "react";
import type { CardView, FieldView, ScoringCardView } from "@/lib/garage/cardView";
import type { Car } from "@/lib/car/types";
import type { PricePatch } from "@/lib/marketcheck/apply";
import { BayImagePanel, type BayVariant, type ImageStatus } from "@/components/design/BayImagePanel";
import { VerifyButton } from "./VerifyButton";
import { CountButton, type CommonnessPatch } from "./CountButton";

function imageStatusLabel(s: ImageStatus): string {
  if (s.source === "pending") return "loading…";
  if (s.source === "manifest") return `manifest pin (${s.file})`;
  if (s.source === "carimage") return `carimage.dev (${s.confidence})`;
  return s.reason ? `silhouette (${s.reason})` : "silhouette";
}

function Tile({ value, label }: { value: string; label: string }) {
  return (
    <div className="bg-[color:var(--stat)] px-2 py-2">
      <div className="font-[family-name:var(--font-display)] text-[18px] font-bold leading-none">{value}</div>
      <div className="mt-1 font-[family-name:var(--font-display)] text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">{label}</div>
    </div>
  );
}

function FieldBadge({ f }: { f: FieldView }) {
  const tone = f.isUnknown
    ? "bg-gray-100 text-gray-500"
    : f.isPending
      ? "bg-gray-100 text-gray-500"
      : f.uncertain
        ? "bg-amber-100 text-amber-800"
        : f.verified
          ? "bg-green-100 text-green-800"
          : "bg-gray-100 text-gray-700";
  return (
    <span className={`ml-2 rounded px-1 text-[10px] uppercase ${tone}`}>
      {f.source || "n/a"}
    </span>
  );
}

function DetailRow({ f }: { f: FieldView }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5">
      <span className="text-xs text-[color:var(--ink-muted)]">{f.label}</span>
      <span className="text-sm">
        <span className={f.isUnknown ? "text-gray-400" : ""}>{f.value}</span>
        <FieldBadge f={f} />
      </span>
    </div>
  );
}

function DetailSection({ title, rows }: { title: string; rows: FieldView[] }) {
  return (
    <div className="border-t border-gray-100 pt-2">
      <div className="mb-1 font-[family-name:var(--font-display)] text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">{title}</div>
      {rows.map((f) => <DetailRow key={f.label} f={f} />)}
    </div>
  );
}

export function Card({
  view,
  car,
  bayIndex,
  onPatch,
  onCommonness,
  onRemove,
  onChange,
}: {
  view: CardView;
  car: Car;
  bayIndex: number;         // 0-based; drives alt-bay color and label
  onPatch: (p: PricePatch) => void;
  onCommonness?: (p: CommonnessPatch) => void;
  onRemove: () => void;
  onChange: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [imageStatus, setImageStatus] = useState<ImageStatus>({ source: "pending" });
  const onImageStatus = useCallback((s: ImageStatus) => setImageStatus(s), []);

  const variant: BayVariant = bayIndex % 2 === 0 ? "navy" : "white";
  const bayLabel = `BAY ${String(bayIndex + 1).padStart(2, "0")}`;

  const { hp, miles, gearbox } = view.tiles;

  const tiles = [
    hp && { value: hp, label: "HP" },
    miles && { value: miles, label: "MILES" },
    gearbox && { value: gearbox.value, label: gearbox.sub },
  ].filter((x): x is { value: string; label: string } => !!x);
  const { eyebrow, title, chips } = view.header;
  const catalogLine =
    view.catalog.status === "hit"
      ? (view.catalog.ambiguousResolvedByListingTrim
          ? "In catalog · picked by listing trim"
          : "In catalog")
      : view.catalog.status === "ambiguous"
        ? view.catalog.statusLine
        : view.catalog.status === "miss"
          ? "Not in catalog yet"
          : "";

  return (
    <article
      className="flex flex-col bg-white"
      style={{
        border: "1.5px solid var(--ink)",
        clipPath: "polygon(0 0, calc(100% - 28px) 0, 100% 28px, 100% 100%, 0 100%)",
      }}
    >
      <BayImagePanel variant={variant} bayLabel={bayLabel} input={view.lookup} onStatus={onImageStatus} />

      <div className="flex flex-grow flex-col gap-3 px-[18px] py-4">
        {/* ----- Header ----- */}
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0">
            {eyebrow && (
              <div className="truncate text-[13px] text-[color:var(--ink-muted)]">{eyebrow}</div>
            )}
            <div className="line-clamp-2 break-words font-[family-name:var(--font-display)] text-[28px] font-bold italic uppercase leading-[1.05]">
              {title}
              {view.catalog.est && (
                <span className="ml-2 align-middle rounded bg-amber-100 px-1 text-[10px] font-semibold uppercase text-amber-800 not-italic">est.</span>
              )}
            </div>
            {chips.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1">
                {chips.map((c) => (
                  <span key={c} className="rounded bg-gray-100 px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[color:var(--ink-muted)]">
                    {c}
                  </span>
                ))}
              </div>
            )}
            {catalogLine && (
              <div className="mt-0.5 text-[11px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
                {catalogLine}
              </div>
            )}
            {view.catalog.status === "hit" && view.catalog.commonness && (
              <div className="mt-0.5 text-[11px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
                {view.catalog.commonness.status === "suspect_zero"
                  ? "No listings found (query may be wrong)"
                  : `${view.catalog.commonness.activeCount.toLocaleString()} active (as of ${view.catalog.commonness.asOf})`}
              </div>
            )}
            {view.scoring && (
              <ScoringBlock scoring={view.scoring} />
            )}
          </div>
          {view.classTier && (
            <div
              className="flex h-[46px] w-[46px] shrink-0 flex-col items-center justify-center font-[family-name:var(--font-display)] leading-none"
              style={{ background: "var(--gold)", transform: "skewX(-8deg)" }}
              aria-label="class"
            >
              <span className="text-[18px] font-bold">{view.classTier}</span>
              <span className="text-[8px]">CLASS</span>
            </div>
          )}
        </div>

        {/* ----- Stat tiles ----- */}
        {tiles.length > 0 && (
          <div className="grid grid-cols-3 gap-1.5 font-[family-name:var(--font-display)]">
            {tiles.map((x) => <Tile key={x.label} value={x.value} label={x.label} />)}
          </div>
        )}

        {/* ----- Footer: rule, price, status, verify ----- */}
        <div
          className="mt-auto flex flex-wrap items-baseline justify-between gap-2 pt-2.5"
          style={{ borderTop: "1.5px solid var(--ink)" }}
        >
          {view.price.text ? (
            <span
              className="font-[family-name:var(--font-display)] text-[28px] font-bold italic leading-none"
              title={view.price.from === "verified" ? "Price from Verify (the page had none)" : undefined}
            >
              {view.price.text}
            </span>
          ) : (
            <span className="text-[12px] text-[color:var(--ink-muted)]">No price yet · press Verify</span>
          )}
          <div className="flex items-center gap-3">
            {view.catalog.status === "hit"
              && view.catalog.commonness == null
              && view.catalog.variantId != null
              && onCommonness && (
              <CountButton variantId={view.catalog.variantId} onCounted={onCommonness} />
            )}
            <VerifyButton car={car} onPatch={onPatch} />
            {view.verifyLabel && (
              <span
                className="font-[family-name:var(--font-display)] text-[12px] font-semibold tracking-[0.08em]"
                style={{ color: view.verifyLabel.tone === "ok" ? "var(--ink)" : "var(--s3)" }}
              >
                {view.verifyLabel.text}
              </span>
            )}
          </div>
        </div>

        {/* ----- Details accordion ----- */}
        <div className="-mb-1 mt-1">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex w-full items-center justify-between font-[family-name:var(--font-display)] text-[11px] uppercase tracking-[0.1em] text-[color:var(--ink-muted)] hover:text-[color:var(--ink)]"
          >
            <span>Details</span>
            <span aria-hidden="true" className="text-[14px] leading-none">{open ? "–" : "+"}</span>
          </button>

          {open && (
            <div className="mt-3 space-y-3">
              <DetailSection title="Identity" rows={view.identity} />
              <DetailSection title="Specs" rows={view.specs} />
              <DetailSection title="Listing" rows={view.listing} />
              <DetailSection title="Trust" rows={view.trust} />
              <DetailSection title="Safety" rows={view.safety} />

              {view.recallsByName.length > 0 && (
                <div className="border-t border-gray-100 pt-2 text-xs text-[color:var(--ink-soft)]">
                  <div className="mb-1 font-[family-name:var(--font-display)] text-[10px] uppercase tracking-[0.08em] text-[color:var(--ink-muted)]">
                    Recall queries
                  </div>
                  {view.recallsByName.map((r) => (
                    <div key={r.name} className="flex gap-2">
                      <span className="font-mono">{r.name}</span>
                      <span className="text-[color:var(--ink-muted)]">{r.campaigns.length} campaign{r.campaigns.length === 1 ? "" : "s"}</span>
                      {r.campaigns.length > 0 && (
                        <span className="truncate text-gray-400">{r.campaigns.join(", ")}</span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {view.errors.length > 0 && (
                <div className="rounded bg-red-50 p-2 text-xs text-red-700">
                  {view.errors.join("; ")}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[color:var(--ink-muted)]">
                <span>Image: {imageStatusLabel(imageStatus)}</span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[color:var(--ink-muted)]">
                <span>Intake: {view.intakeMode}</span>
                <span className="truncate font-mono">{view.vin}</span>
              </div>

              {view.finalLink && (
                <a
                  className="block truncate text-xs text-blue-600 hover:underline"
                  href={view.finalLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Listing link
                </a>
              )}

              <div className="flex gap-2 pt-1">
                <button className="rounded border border-gray-300 px-2 py-1 text-xs" onClick={onChange}>Change</button>
                <button className="rounded border border-gray-300 px-2 py-1 text-xs text-red-700" onClick={onRemove}>Remove</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

function ScoringBlock({ scoring }: { scoring: ScoringCardView }) {
  const [open, setOpen] = useState(false);
  if (!scoring.eligible) {
    return (
      <div className="mt-1 truncate text-[11px] text-amber-900">
        {scoring.ineligibleReasonLabel}
      </div>
    );
  }
  const score = scoring.carScore ?? 0;
  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded border border-[color:var(--ink)]/30 bg-white px-2 py-0.5 text-[11px] uppercase tracking-[0.08em]"
      >
        <span className="font-[family-name:var(--font-display)] text-[14px] font-bold not-italic">
          {score.toFixed(1)}
        </span>
        <span className="text-[color:var(--ink-muted)]">car score</span>
        <span>{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="mt-1 rounded border border-[color:var(--ink)]/20 bg-[color:var(--paper)] p-2 text-[11px]">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[10px] uppercase text-[color:var(--ink-muted)]">
                <th className="py-0.5 pr-2">attribute</th>
                <th className="pr-2">raw</th>
                <th className="pr-2">source</th>
                <th className="pr-2">weight</th>
                <th>score</th>
              </tr>
            </thead>
            <tbody>
              {scoring.attributes.map((a) => (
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
        </div>
      )}
    </div>
  );
}

