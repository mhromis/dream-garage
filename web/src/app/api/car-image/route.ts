// GET /api/car-image?year=&make=&model=&trim=&color=&body=&variant=
//   variant = catalog variant id; a carimage pin for it in the image
//   manifest (carimagePins) picks the carimage vehicle directly.
//   200 image/webp with X-DG-Image-Source: carimage and
//       X-DG-Image-Confidence: high|medium, Cache-Control: private,
//       max-age=86400. Body is the render bytes, never written to
//       disk.
//   non-200 application/json { source: "silhouette", reason } when
//     the pipeline couldn't deliver a render. Never returns the key,
//     an upstream URL, or raw upstream error text.

import { NextResponse } from "next/server";
import { runPipeline } from "@/lib/carimage/orchestrator";
import { findCarimagePin, readManifest } from "@/lib/images/manifest";

const BAD_INPUT_STATUS = 400;

// "62" -> 62; anything but a plain positive integer -> null.
export function parseVariantId(s: string | null): number | null {
  return s && /^[0-9]+$/.test(s) ? Number(s) : null;
}
const SILHOUETTE_STATUS: Record<string, number> = {
  disabled: 503,
  no_match: 404,
  low_confidence: 404,
  resolve_failed: 502,
  cap_reached: 429,
  quota_exceeded: 429,
  rate_limited: 429,
  timeout: 504,
  fetch_failed: 502,
  body_mismatch: 404,
};

function bad(reason: string, status = BAD_INPUT_STATUS) {
  return NextResponse.json(
    { source: "silhouette", reason },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const yearStr = url.searchParams.get("year");
  const make = url.searchParams.get("make") ?? "";
  const model = url.searchParams.get("model") ?? "";
  const trim = url.searchParams.get("trim");
  const color = url.searchParams.get("color");
  const body = url.searchParams.get("body");

  const year = yearStr ? Number(yearStr) : NaN;
  if (!Number.isFinite(year) || year < 1900 || year > 2100) return bad("invalid_year");
  if (!make.trim() || !model.trim()) return bad("invalid_make_model");

  const variantId = parseVariantId(url.searchParams.get("variant"));
  const pin = variantId != null ? findCarimagePin(await readManifest(), variantId) : null;

  const outcome = await runPipeline({
    year, make: make.trim(), model: model.trim(),
    trim: trim?.trim() || null,
    color: color?.trim() || null,
    body: body?.trim() || null,
    pin: pin ? { make: pin.make, model: pin.model, year: pin.year, view: pin.view, resolution: pin.resolution } : null,
  });

  if (outcome.kind === "silhouette") {
    const status = SILHOUETTE_STATUS[outcome.reason] ?? 502;
    return NextResponse.json(
      { source: "silhouette", reason: outcome.reason },
      { status, headers: { "Cache-Control": "no-store" } },
    );
  }

  // Convert Uint8Array to BodyInit without touching disk.
  return new Response(new Uint8Array(outcome.bytes), {
    status: 200,
    headers: {
      "Content-Type": outcome.contentType,
      "Cache-Control": "private, max-age=86400",
      "X-DG-Image-Source": "carimage",
      "X-DG-Image-Confidence": outcome.confidence,
      ...(outcome.colorPreset ? { "X-DG-Image-Color": outcome.colorPreset } : {}),
    },
  });
}
