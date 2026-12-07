// Filled slot card (D40 design pass). Renders ONLY from a CardView
// plus the raw Car (for the Verify flow). Layout mirrors the mock in
// docs/design/livery-reference.html:
//   - 170px image panel with bay label, diagonal livery stripes and
//     silhouette (odd bays navy/light car, even bays white/dark car)
//   - header: year+make muted / model display italic / "?" class badge
//   - three stat tiles: HP, miles, gearbox
//   - footer rule, price (display italic) and status + verify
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

function tileValue(f: FieldView | undefined): string {
  if (!f || f.isUnknown) return "—";
  return f.value;
}

// Miles -> short form: 9589 -> 9.6K, 128450 -> 128K.
function shortMiles(raw: string | undefined): string {
  if (!raw) return "—";
  const digits = raw.replace(/[^\d]/g, "");
  const n = Number(digits);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 100_000) return `${Math.round(n / 1000)}K`;
  if (n >= 1_000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

// Transmission -> gearbox tile text, kept short. "Automatic" -> "AT",
// "Manual" -> "MT", keeps a trailing speed like "6-speed" when present.
function gearboxShort(raw: string | undefined): { value: string; sub: string } {
  if (!raw || raw === "unknown") return { value: "—", sub: "GEARBOX" };
  const s = raw.toLowerCase();
  const speed = raw.match(/(\d+)\s*[- ]?\s*speed/i)?.[1];
  let kind = raw.toUpperCase();
  if (/manual|mt\b/.test(s)) kind = "MT";
  else if (/automatic|at\b|cvt|dct|dsg/.test(s)) {
    if (/cvt/.test(s)) kind = "CVT";
    else if (/dct|dsg/.test(s)) kind = "DCT";
    else kind = "AT";
  }
  return { value: kind, sub: speed ? `${speed}-SPEED` : "GEARBOX" };
}

function findSpec(view: CardView, label: string): FieldView | undefined {
  return view.specs.find((f) => f.label === label);
}

function statusChip(view: CardView): { text: string; color: string } {
  const priceMismatch = view.errors.includes("price_mismatch");
  if (priceMismatch) return { text: "PRICE MISMATCH", color: "var(--s3)" };
  const trust = view.trust[0];
  if (!trust) return { text: "UNVERIFIED", color: "var(--s3)" };
  if (trust.value === "verified") return { text: "VERIFIED", color: "var(--ink)" };
  if (trust.value === "no price to verify") return { text: "PRICE UNKNOWN", color: "var(--ink-muted)" };
  return { text: "UNVERIFIED", color: "var(--s3)" };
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

  const hp = findSpec(view, "Horsepower");
  const miles = view.listing.find((f) => f.label === "Mileage");
  const tx = findSpec(view, "Transmission");
  const gearbox = gearboxShort(tx?.value);

  const priceField = view.listing.find((f) => f.label === "Price");
  const priceText = priceField && !priceField.isUnknown ? priceField.value : "PRICE UNKNOWN";
  const status = statusChip(view);

  const yearMake = [view.identity[0]?.value, view.identity[1]?.value]
    .filter((v) => v && v !== "unknown")
    .join(" ");
  // When the catalog gave us a hit, prefer its generation+trim name
  // (e.g. "987.1 Cayman S") over the vPIC model string.
  const catalogName = view.catalog.name;
  const model = catalogName
    ? catalogName
    : view.identity[2]?.value && view.identity[2].value !== "unknown"
      ? view.identity[2].value
      : view.titleLine || "Car";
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
            {yearMake && (
              <div className="text-[13px] text-[color:var(--ink-muted)] truncate">{yearMake}</div>
            )}
            <div className="truncate font-[family-name:var(--font-display)] text-[28px] font-bold italic uppercase leading-none">
              {model}
              {view.catalog.est && (
                <span className="ml-2 align-middle rounded bg-amber-100 px-1 text-[10px] font-semibold uppercase text-amber-800 not-italic">est.</span>
              )}
            </div>
            {view.catalog.phaseTag && (
              <div className="mt-0.5 inline-block rounded bg-gray-100 px-1.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[color:var(--ink-muted)]">
                {view.catalog.phaseTag}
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
          <div
            className="flex h-[46px] w-[46px] shrink-0 flex-col items-center justify-center font-[family-name:var(--font-display)] leading-none"
            style={{ background: "var(--gold)", transform: "skewX(-8deg)" }}
            aria-label="class"
            title="Class comes later"
          >
            <span className="text-[18px] font-bold">?</span>
            <span className="text-[8px]">CLASS</span>
          </div>
        </div>

        {/* ----- Stat tiles ----- */}
        <div className="grid grid-cols-3 gap-1.5 font-[family-name:var(--font-display)]">
          <Tile value={tileValue(hp)} label="HP" />
          <Tile value={shortMiles(miles?.value)} label="MILES" />
          <Tile value={gearbox.value} label={gearbox.sub} />
        </div>

        {/* ----- Footer: rule, price, status, verify ----- */}
        <div
          className="mt-auto flex flex-wrap items-baseline justify-between gap-2 pt-2.5"
          style={{ borderTop: "1.5px solid var(--ink)" }}
        >
          <span className="font-[family-name:var(--font-display)] text-[28px] font-bold italic leading-none">
            {priceText}
          </span>
          <div className="flex items-center gap-3">
            {view.catalog.status === "hit"
              && view.catalog.commonness == null
              && view.catalog.variantId != null
              && onCommonness && (
              <CountButton variantId={view.catalog.variantId} onCounted={onCommonness} />
            )}
            <VerifyButton car={car} onPatch={onPatch} />
            <span
              className="font-[family-name:var(--font-display)] text-[12px] font-semibold tracking-[0.08em]"
              style={{ color: status.color }}
            >
              {status.text}
            </span>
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
      <div className="mt-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-900">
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

