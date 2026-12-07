// carimage.dev API client. Server-only so the Bearer key never ships
// to the browser. The key never appears in URLs — Authorization goes
// in the header — but we still log only the endpoint path, HTTP
// status and error class, never the full URL or any header.

import "server-only";

import type {
  Confidence, RenderResult, ResolveInput, ResolveResult, ResolvedVehicle,
} from "./types";

const BASE = "https://carimage.dev";
const UA = "DreamGarage/0.1 (personal project)";

const ENV_KEY = "CARIMAGE_API_KEY";
const RESOLVE_PATH = "/api/v1/images/resolve";
const OPTIONS_PATH = "/api/v1/images/options";
const CAR_PATH    = "/api/v1/images/car";

const RENDER_TIMEOUT_MS = 30_000;

export function isEnabled(): boolean {
  const k = process.env[ENV_KEY];
  return !!k && k.trim().length > 0;
}

function apiKey(): string {
  const k = process.env[ENV_KEY];
  if (!k) throw new Error("carimage_disabled");
  return k;
}

function maskedLog(endpoint: string, status: number | string, extra = ""): void {
  console.log(`[carimage] ${endpoint} status=${status}${extra ? " " + extra : ""}`);
}

function errorClass(e: unknown): string {
  if (e instanceof Error) return e.constructor.name;
  return typeof e;
}

function parseIntHeader(h: Headers, name: string): number | null {
  const v = h.get(name);
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

// ------------------------------------------------------------------
// Resolve

interface ResolveResponse {
  data?: {
    params?: {
      // Upstream `params` returns slugs under plain keys (no _slug
      // suffix). `vehicle_id` is present too, but the render endpoint
      // takes make+model+year, so we store those.
      vehicle_id?: string;
      make?: string;    // slug
      model?: string;   // slug
      year?: number;
      view?: string | null;
      color?: string | null;
    };
    display?: {
      make_name?: string;
      model_name?: string;
    };
    confidence?: string;
    extracted?: { year?: number; color?: string | null; view?: string | null };
  };
}

function parseConfidence(c: unknown): Confidence | null {
  if (c === "high" || c === "medium" || c === "low") return c;
  return null;
}

export async function resolveVehicle(input: ResolveInput): Promise<ResolveResult> {
  if (!isEnabled()) return { kind: "fetch_failed" };

  // carimage's own docs note "view and paint words are read, other
  // descriptions are not" — trim is ignored by the matcher and, when
  // it's a multi-value NHTSA string like "3.3T, 3.3T Sport Advanced,
  // 3.3T Sport Prestige", it causes a 404. Send year/make/model only.
  const query = `${input.year} ${input.make} ${input.model}`.trim();

  let resp: Response;
  try {
    resp = await fetch(BASE + RESOLVE_PATH, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey()}`,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "User-Agent": UA,
      },
      body: JSON.stringify({ query }),
    });
  } catch (e) {
    maskedLog(RESOLVE_PATH, "fetch_error", `class=${errorClass(e)}`);
    return { kind: "fetch_failed" };
  }

  maskedLog(RESOLVE_PATH, resp.status);

  if (resp.status === 404) return { kind: "no_match" };
  if (resp.status >= 400) return { kind: "fetch_failed" };

  let json: unknown = null;
  try { json = await resp.json(); } catch { return { kind: "fetch_failed" }; }

  const r = (json ?? {}) as ResolveResponse;
  const p = r.data?.params;
  const confidence = parseConfidence(r.data?.confidence);
  if (!p?.make || !p.model || typeof p.year !== "number" || !confidence) {
    return { kind: "fetch_failed" };
  }

  // Year sanity: upstream params.year must match our input (D42 rule:
  // no render on year mismatch).
  if (p.year !== input.year) return { kind: "no_match" };

  if (confidence === "low") return { kind: "low_confidence" };

  const vehicle: ResolvedVehicle = {
    makeSlug: p.make,
    modelSlug: p.model,
    year: p.year,
    confidence,
    displayMake: r.data?.display?.make_name ?? input.make,
    displayModel: r.data?.display?.model_name ?? input.model,
  };
  return { kind: "ok", vehicle };
}

// ------------------------------------------------------------------
// Options

interface OptionsResponse {
  data?: {
    colors?: Array<string | { name?: string }>;
    views?: Array<string | { name?: string }>;
  };
}

function pickNames(arr: unknown): string[] {
  if (!Array.isArray(arr)) return [];
  const out: string[] = [];
  for (const v of arr) {
    if (typeof v === "string") out.push(v);
    else if (v && typeof v === "object" && "name" in v && typeof (v as {name: unknown}).name === "string") {
      out.push((v as {name: string}).name);
    }
  }
  return out;
}

export async function fetchOptions(): Promise<{ colors: string[]; views: string[] } | null> {
  if (!isEnabled()) return null;
  let resp: Response;
  try {
    resp = await fetch(BASE + OPTIONS_PATH, {
      headers: { "Authorization": `Bearer ${apiKey()}`, "Accept": "application/json", "User-Agent": UA },
    });
  } catch (e) {
    maskedLog(OPTIONS_PATH, "fetch_error", `class=${errorClass(e)}`);
    return null;
  }
  maskedLog(OPTIONS_PATH, resp.status);
  if (!resp.ok) return null;
  let json: unknown = null;
  try { json = await resp.json(); } catch { return null; }
  const o = (json ?? {}) as OptionsResponse;
  return { colors: pickNames(o.data?.colors), views: pickNames(o.data?.views) };
}

// ------------------------------------------------------------------
// Render

export interface RenderParams {
  makeSlug: string;
  modelSlug: string;
  year: number;
  colorPreset?: string | null;   // when null, carimage picks the default paint
  view: string;                   // e.g. "front-3-4"
  width?: number;                 // default 800
  // carimage size preset (longer side: small 640, medium 1280, hd 1920,
  // 2k 2560). When set, w is not sent: carimage lets w override it.
  // Size never changes the monthly count (vehicle + color + angle).
  resolution?: "small" | "medium" | "hd" | "2k";
  format?: "webp" | "png" | "jpg";
  framing?: "balanced" | "tight" | "wide";
}

async function withTimeout<T>(p: Promise<T>, ms: number, onAbort: () => void): Promise<T | "timeout"> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race<T | "timeout">([
      p,
      new Promise<"timeout">((resolve) => {
        timer = setTimeout(() => { onAbort(); resolve("timeout"); }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function fetchRender(params: RenderParams): Promise<RenderResult> {
  if (!isEnabled()) return { kind: "fetch_failed" };

  const url = new URL(BASE + CAR_PATH);
  url.searchParams.set("make", params.makeSlug);
  url.searchParams.set("model", params.modelSlug);
  url.searchParams.set("year", String(params.year));
  url.searchParams.set("view", params.view);
  url.searchParams.set("format", params.format ?? "webp");
  if (params.resolution) url.searchParams.set("resolution", params.resolution);
  else url.searchParams.set("w", String(params.width ?? 800));
  if (params.framing) url.searchParams.set("framing", params.framing);
  if (params.colorPreset) url.searchParams.set("color", params.colorPreset);

  const controller = new AbortController();
  let resp: Response | "timeout";
  try {
    resp = await withTimeout(
      fetch(url, {
        headers: { "Authorization": `Bearer ${apiKey()}`, "Accept": "image/*", "User-Agent": UA },
        signal: controller.signal,
      }),
      RENDER_TIMEOUT_MS,
      () => controller.abort(),
    );
  } catch (e) {
    maskedLog(CAR_PATH, "fetch_error", `class=${errorClass(e)}`);
    return { kind: "fetch_failed" };
  }

  if (resp === "timeout") {
    maskedLog(CAR_PATH, "timeout");
    return { kind: "timeout" };
  }

  maskedLog(CAR_PATH, resp.status);

  if (resp.status === 402) return { kind: "quota_exceeded" };
  if (resp.status === 429 || resp.status === 503) {
    const retry = Number(resp.headers.get("retry-after"));
    return { kind: "rate_limited", retryAfterSec: Number.isFinite(retry) ? retry : null };
  }
  if (!resp.ok) return { kind: "fetch_failed" };

  const contentType = resp.headers.get("content-type") ?? "image/webp";
  let bytes: Uint8Array;
  try {
    const buf = await resp.arrayBuffer();
    bytes = new Uint8Array(buf);
  } catch (e) {
    maskedLog(CAR_PATH, "read_error", `class=${errorClass(e)}`);
    return { kind: "fetch_failed" };
  }
  return {
    kind: "ok",
    bytes,
    contentType,
    used: parseIntHeader(resp.headers, "X-Vehicle-Images-Used"),
    included: parseIntHeader(resp.headers, "X-Vehicle-Images-Included"),
  };
}
