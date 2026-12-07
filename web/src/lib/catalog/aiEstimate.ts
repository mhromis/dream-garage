// AI estimate of horsepower, curb weight, engine configuration, and
// aspiration (D54 extension). One call per new variant.
//
// Ported from spikes/spike_3/ai_estimate.py and extended per D54.
// Key from ANTHROPIC_KEY (explicit), never logged. Budget enforced.

import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { tryReserve } from "../budget/anthropic";

export const MODEL = "claude-haiku-5-5";
const WEB_SEARCH_TOOL_TYPE = "web_search_20250305" as const;
const MAX_TOKENS = 2048;

export interface EngineHint {
  cylinders: number | null;
  displacementL: number | null;
  transmission_code: string | null;   // D43-normalized (M6, A6, SA6, AV, ...)
  // "confident" — EPA pick we trust to override a vPIC disagreement.
  // "likely"    — EPA pick was uncertain; present as a soft hint only.
  confidence: "confident" | "likely";
}

export interface VpicEngine {
  cylinders: number | null;
  displacementL: number | null;
  engineModel: string | null;        // vPIC EngineModel, e.g. "LD8"
}

export interface AiEstimateInput {
  year: number;
  make: string;
  model: string;
  trim?: string | null;
  // D57: when supplied, the prompt asks for the horsepower of THIS
  // engine (not the vPIC-labeled trim) and asks the model to name the
  // trim that engine belongs to. vpic_engine is included so the
  // model can see the disagreement and say so in notes.
  engine_hint?: EngineHint;
  vpic_engine?: VpicEngine;
}

export type EngineConfigValue = "inline" | "v" | "flat" | "rotary" | "w" | "none" | "unknown";
export type AspirationValue = "na" | "turbo" | "supercharged" | "twincharged" | "none" | "unknown";
export type DrivetrainValue = "rwd" | "fwd" | "awd" | "unknown";

export interface AiEstimateParsed {
  horsepower: number | null;
  curb_weight_lb: number | null;
  engine_configuration: EngineConfigValue;
  aspiration: AspirationValue;
  drivetrain: DrivetrainValue;
  // D57: trim that the engine_hint engine belongs to. Null when no
  // engine_hint was provided or the model couldn't pin it down.
  // Optional on the type because pre-D57 responses don't include it.
  trim_for_engine?: string | null;
  confidence: "high" | "medium" | "low";
  sources: { url: string; field: string }[];
  notes: string | null;
}

export interface AiEstimateResult {
  parsed: AiEstimateParsed | null;
  cited_urls: string[];
  raw_text: string;
  model: string;
  stop_reason: string | null;
  web_search_error: string | null;
  error: string | null;
  fetched_at: string;
}

export function buildPrompt(i: AiEstimateInput): string {
  const trimBit = i.trim ? ` ${i.trim}` : "";
  const engineBits: string[] = [];
  if (i.engine_hint) {
    const h = i.engine_hint;
    const engineLabel = (h.displacementL != null && h.cylinders != null)
      ? `${h.displacementL.toFixed(1)}L ${h.cylinders}-cylinder`
      : (h.displacementL != null ? `${h.displacementL.toFixed(1)}L` : `${h.cylinders}-cylinder`);
    const trans = h.transmission_code ? ` paired with a ${h.transmission_code} transmission` : "";
    const soft = h.confidence === "likely" ? "likely " : "";
    engineBits.push(
      `This car ${soft}has a ${engineLabel} engine${trans} (from the EPA fueleconomy.gov match).\n` +
      `Report horsepower (SAE net) and curb weight for THIS engine, not the base trim's.\n` +
      `Also report "trim_for_engine": the trim name this engine belongs to in this model year.`
    );
  }
  if (i.vpic_engine && (i.vpic_engine.cylinders != null || i.vpic_engine.displacementL != null)) {
    const v = i.vpic_engine;
    const vLabel = (v.displacementL != null && v.cylinders != null)
      ? `${v.displacementL.toFixed(1)}L ${v.cylinders}-cylinder`
      : (v.displacementL != null ? `${v.displacementL.toFixed(1)}L` : `${v.cylinders}-cylinder`);
    const modelBit = v.engineModel ? ` (vPIC EngineModel "${v.engineModel}")` : "";
    engineBits.push(
      `vPIC decoded the engine as ${vLabel}${modelBit}. ` +
      (i.engine_hint && i.engine_hint.confidence === "confident"
        ? `If this disagrees with the EPA engine above, trust the EPA engine and say so in notes.`
        : `If the EPA and vPIC engines disagree, say so in notes.`)
    );
  }
  const engineBlock = engineBits.length > 0 ? engineBits.join("\n\n") + "\n\n" : "";

  return (
    `Find the manufacturer-rated peak horsepower (SAE net, hp), curb weight ` +
    `(pounds), engine configuration, aspiration and drivetrain for the ${i.year} ${i.make} ${i.model}${trimBit}.\n\n` +
    engineBlock +
    `Use the web_search tool to find authoritative sources (the manufacturer's own specs page, ` +
    `Car and Driver, Motor Trend, NHTSA, or EPA). Prefer the OE rating over aftermarket figures. ` +
    `If the exact trim is ambiguous and you cannot pin it down, report the base-trim values and say so in notes.\n\n` +
    `engine_configuration is one of: "inline", "v", "flat", "rotary", "w", "none" (electric with no ICE), "unknown".\n` +
    `aspiration is one of: "na", "turbo", "supercharged", "twincharged", "none" (electric), "unknown".\n` +
    `drivetrain is one of: "rwd", "fwd", "awd", "unknown". If the car was sold in multiple drivetrains for this trim and no one dominates, pick the base/stock configuration for that trim.\n` +
    `A pure electric car (no ICE at all) gets engine_configuration="none" and aspiration="none".\n` +
    `trim_for_engine is a string (e.g. "GT", "Si", "AMG") or null when no engine_hint was given or you cannot pin it down.\n` +
    `If a field is not confirmable, use "unknown".\n\n` +
    `Respond ONLY with a single JSON object, no prose before or after:\n` +
    `{"horsepower": <int or null>, "curb_weight_lb": <int or null>, ` +
    `"engine_configuration": "...", "aspiration": "...", "drivetrain": "...", ` +
    `"trim_for_engine": "<string>" | null, ` +
    `"confidence": "high" | "medium" | "low", ` +
    `"sources": [{"url": "<full URL>", "field": "horsepower" | "curb_weight_lb" | "engine_configuration" | "aspiration" | "drivetrain" | "trim_for_engine" | "all"}], ` +
    `"notes": "<one short line>"}\n\n` +
    `If no source found, set numbers to null, non-numeric fields to "unknown", ` +
    `"trim_for_engine" to null, and confidence to "low". Do not include any other text.`
  );
}

function extractJson(text: string): AiEstimateParsed | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)) as AiEstimateParsed; } catch { return null; }
}

function client(): Anthropic {
  const key = process.env.ANTHROPIC_KEY || "";
  if (!key) throw new Error("ANTHROPIC_KEY not set");
  return new Anthropic({ apiKey: key });
}

export async function estimate(input: AiEstimateInput): Promise<AiEstimateResult> {
  const fetchedAt = new Date().toISOString();

  const reserved = await tryReserve("anthropic");
  if (!reserved.ok) {
    return {
      parsed: null, cited_urls: [], raw_text: "", model: MODEL,
      stop_reason: null, web_search_error: null,
      error: `budget: ${reserved.reason}`, fetched_at: fetchedAt,
    };
  }

  let resp;
  try {
    resp = await client().messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      tools: [{ type: WEB_SEARCH_TOOL_TYPE, name: "web_search", max_uses: 3 }],
      messages: [{ role: "user", content: buildPrompt(input) }],
    });
  } catch (e) {
    return {
      parsed: null, cited_urls: [], raw_text: "", model: MODEL,
      stop_reason: null, web_search_error: null,
      error: `client: ${(e as Error).name}`, fetched_at: fetchedAt,
    };
  }

  let text = "";
  const citations: string[] = [];
  let webErr: string | null = null;
  for (const block of resp.content as unknown as Array<Record<string, unknown>>) {
    const bt = block.type;
    if (bt === "text") {
      text += (block.text as string) || "";
    } else if (bt === "web_search_tool_result") {
      const content = block.content;
      if (Array.isArray(content)) {
        for (const r of content) {
          const url = (r as { url?: string }).url;
          if (url) citations.push(url);
        }
      } else if (content && typeof content === "object" &&
                 (content as { type?: string }).type === "web_search_tool_result_error") {
        webErr = (content as { error_code?: string }).error_code || "unknown_error";
      }
    }
  }

  const parsed = extractJson(text);
  return {
    parsed, cited_urls: citations.slice(0, 10), raw_text: text,
    model: MODEL, stop_reason: resp.stop_reason, web_search_error: webErr,
    error: parsed ? null : "parse_failure", fetched_at: fetchedAt,
  };
}
