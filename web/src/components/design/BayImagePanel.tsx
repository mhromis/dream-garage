// 170px livery image panel: bay label top-left, diagonal three-stripe
// band, and the chosen image. Priority order per D42:
//   1) manual manifest pin (override)
//   2) carimage.dev render (via /api/car-image)
//   3) body-style silhouette (always, as the fallback)
//
// While the carimage render is loading, the silhouette renders under
// the stripe-sweep animation so the panel never looks empty.

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Silhouette } from "./Silhouette";
import { pickEntry } from "@/lib/images/lookup";
import type { LookupInput } from "@/lib/images/types";
import { useManifest } from "@/lib/images/useManifest";

export type BayVariant = "navy" | "white";

export type ImageStatus =
  | { source: "pending" }
  | { source: "manifest"; file: string }
  | { source: "carimage"; url: string; confidence: "high" | "medium" }
  | { source: "silhouette"; reason: string | null };

interface Props {
  variant: BayVariant;
  bayLabel: string;
  input: LookupInput;
  onStatus?: (s: ImageStatus) => void;
}

export function BayImagePanel({ variant, bayLabel, input, onStatus }: Props) {
  const manifest = useManifest();
  // The carimage result is stored with the lookup it answers, and the
  // displayed status is derived from it, so a lookup change shows
  // "pending" without a synchronous setState inside the effect.
  const lookupKey = [input.year, input.make, input.model, input.trim, input.color, input.bodyStyle, input.variantId].join("|");
  const [fetched, setFetched] = useState<{ key: string; status: ImageStatus } | null>(null);
  // Which image (manifest file or blob URL) failed to load in the <img>.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const manifestHit = useMemo(() => {
    if (!manifest) return null;
    const r = pickEntry(input, manifest);
    return r?.kind === "hit" ? r : null;
  }, [manifest, input]);

  const status: ImageStatus = useMemo(() => {
    if (!manifest) return { source: "pending" };
    if (manifestHit) return { source: "manifest", file: manifestHit.file };
    return fetched?.key === lookupKey ? fetched.status : { source: "pending" };
  }, [manifest, manifestHit, fetched, lookupKey]);
  const statusSrc = status.source === "manifest" ? `/car-art/${status.file}`
    : status.source === "carimage" ? status.url : null;
  const imageFailed = statusSrc !== null && failedSrc === statusSrc;

  const blobUrlRef = useRef<string | null>(null);

  // One effect drives the source. Priority: pending manifest fetch ->
  // manifest hit -> carimage (fetch) -> silhouette fallback.
  useEffect(() => {
    if (!manifest) return;      // wait for manifest before deciding
    let cancelled = false;

    const release = () => {
      if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    };

    if (manifestHit) {
      release();
      return;
    }

    // No pin → try carimage. Until the result for this lookup lands,
    // status derives to pending, so the card shows a silhouette with
    // the reading sweep.
    const setStatus = (s: ImageStatus) => setFetched({ key: lookupKey, status: s });

    const qs = new URLSearchParams();
    if (input.year) qs.set("year", String(input.year));
    if (input.make) qs.set("make", input.make);
    if (input.model) qs.set("model", input.model);
    if (input.trim) qs.set("trim", input.trim);
    if (input.color) qs.set("color", input.color);
    if (input.bodyStyle) qs.set("body", input.bodyStyle);
    if (input.variantId != null) qs.set("variant", String(input.variantId));

    (async () => {
      try {
        // Let the server drive caching via Cache-Control:
        //   200 render  -> private, max-age=86400 (1 day)
        //   silhouette  -> no-store (don't keep a bad outcome around)
        const resp = await fetch(`/api/car-image?${qs.toString()}`);
        if (cancelled) return;
        if (!resp.ok) {
          let reason: string | null = null;
          try {
            const body = await resp.json();
            reason = typeof body?.reason === "string" ? body.reason : null;
          } catch { /* ignore */ }
          setStatus({ source: "silhouette", reason });
          return;
        }
        const confRaw = resp.headers.get("X-DG-Image-Confidence");
        const confidence = confRaw === "high" || confRaw === "medium" ? confRaw : "high";
        const blob = await resp.blob();
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        release();
        blobUrlRef.current = url;
        setStatus({ source: "carimage", url, confidence });
      } catch {
        if (!cancelled) setStatus({ source: "silhouette", reason: "fetch_failed" });
      }
    })();

    return () => { cancelled = true; };
  }, [manifest, manifestHit, lookupKey, input.year, input.make, input.model, input.trim, input.color, input.bodyStyle, input.variantId]);

  // Release blob URL on unmount.
  useEffect(() => () => {
    if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
  }, []);

  // Surface status up for the Details row.
  useEffect(() => { onStatus?.(status); }, [status, onStatus]);

  const isNavy = variant === "navy";
  const panelBg = isNavy ? "var(--ink)" : "#ffffff";
  const labelColor = isNavy ? "#ffffff" : "var(--ink)";
  const silhouetteVariant = isNavy ? "light" : "dark";

  // Show the real image when we have one (manifest or carimage) and
  // it hasn't errored loading in the <img>.
  const showManifest = status.source === "manifest" && !imageFailed;
  const showCarimage = status.source === "carimage" && !imageFailed;
  const showPhoto = showManifest || showCarimage;

  return (
    <div className="relative h-[170px] w-full overflow-hidden" style={{ background: panelBg }}>
      {/* Diagonal livery stripes. Visible behind silhouettes and the
          transparent carimage render; hidden behind an opaque manifest
          photo so they don't peek through. Animated while pending. */}
      {!showManifest && (
        <div
          className={`${status.source === "pending" ? "dg-stripe-sweep" : ""} pointer-events-none absolute inset-x-[-20px] top-[74px] flex flex-col gap-1`}
          style={{ transform: "skewY(-6deg)" }}
          aria-hidden="true"
        >
          <div className="h-[10px]" style={{ background: "var(--s1)" }} />
          <div className="h-[10px]" style={{ background: "var(--s2)" }} />
          <div className="h-[10px]" style={{ background: "var(--s3)" }} />
        </div>
      )}

      <span
        className="absolute left-3.5 top-3 z-10 font-[family-name:var(--font-display)] text-[13px] font-bold tracking-[0.08em]"
        style={{ color: labelColor }}
      >
        {bayLabel}
      </span>

      {showManifest && status.source === "manifest" ? (
        <img
          src={`/car-art/${status.file}`}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
          onError={() => setFailedSrc(statusSrc)}
        />
      ) : showCarimage && status.source === "carimage" ? (
        <img
          src={status.url}
          alt=""
          className="absolute inset-0 h-full w-full object-contain"
          onError={() => setFailedSrc(statusSrc)}
        />
      ) : (
        <div className="relative flex h-full items-center justify-center px-4">
          <div className="w-[280px]">
            <Silhouette body={input.bodyStyle} color={input.color} variant={silhouetteVariant} className="block w-full" />
          </div>
        </div>
      )}
    </div>
  );
}
