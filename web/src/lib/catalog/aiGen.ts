// Generation identifier via Anthropic + web_search_20250305.
// Ported verbatim from spikes/spike_3b/ai_gen.py.
//
// One call per unseen generation. Key loaded from ANTHROPIC_KEY (not
// ANTHROPIC_API_KEY) and passed explicitly. Never logged. Every call
// goes through the anthropic budget counter.

import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { tryReserve } from "../budget/anthropic";

export const MODEL = "claude-haiku-5-5";
const WEB_SEARCH_TOOL_TYPE = "web_search_20250305" as const;
const MAX_TOKENS = 2000;

export const AI_GEN_SYSTEM = `You identify the generation of a specific car for an enthusiast catalog.

Rules:
- \`generation_code\` is the model's own chassis / platform / production code as enthusiasts use it (e.g. Porsche Cayman: 987, 981, 982; BMW 3 Series: E46, E90, F30, G20; Mazda Miata: NA, NB, NC, ND; Nissan GT-R: R35; Toyota Land Cruiser: J200, J300; Ford F-150: P415, P552, P702; Toyota Supra: A80, A90).
- NEVER return a shared platform code like MEB, MQB, TNGA or CLAR. Those cover many models. Use the MODEL's own code, or a plain ordinal like "1st gen" / "2nd gen" if no common code exists.
- \`phase\` holds facelift splits ONLY (e.g. 987.1 vs 987.2, E46 pre-LCI vs LCI, G20 pre-LCI vs LCI, 1997 LS 400 vs 1998 LS 400 facelift). If no facelift split applies, phase is null.
- \`year_start\` = first model year of this generation. \`year_end\` = last model year, or null if still in production.
- \`generation_name\` is a short human label like "987 Cayman" or "E46 3 Series".
- \`confidence\`: "high" if an enthusiast reference or OEM source explicitly confirms the code; "medium" if inferred from year ranges; "low" if guessing.
- \`check_me\` = true when confidence < high OR when the car might sit at a facelift boundary year.

Return ONE JSON object only (no prose, no markdown fences). Keep every \`note\` under 80 characters so the response fits in the token budget:
{"generation_code": "...", "generation_name": "...", "year_start": 2006, "year_end": 2012, "phase": "987.1" or null, "confidence": "high"|"medium"|"low", "check_me": false, "sources": [{"url": "...", "note": "<=80 chars"}], "notes": "<=200 chars"}
`;

export interface AiGenInput {
  year: number;
  make: string;
  model: string;
  trim?: string | null;
  engine?: string | null;
}

export interface AiGenParsed {
  generation_code: string;
  generation_name: string | null;
  year_start: number;
  year_end: number | null;
  phase: string | null;
  confidence: "high" | "medium" | "low";
  check_me: boolean;
  sources: { url: string; note: string }[];
  notes: string | null;
}

export interface AiGenResult {
  parsed: AiGenParsed | null;
  cited_urls: string[];
  raw_text: string;
  model: string;
  stop_reason: string | null;
  web_search_error: string | null;
  error: string | null;
}

function extractJson(text: string): AiGenParsed | null {
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as AiGenParsed; } catch { return null; }
}

function client(): Anthropic {
  const key = process.env.ANTHROPIC_KEY || "";
  if (!key) throw new Error("ANTHROPIC_KEY not set");
  return new Anthropic({ apiKey: key });
}

export async function identifyGeneration(input: AiGenInput): Promise<AiGenResult> {
  const prompt =
    `Car: ${input.year} ${input.make} ${input.model}` +
    (input.trim ? ` ${input.trim}` : "") +
    (input.engine ? ` (engine: ${input.engine})` : "") +
    `\n\nIdentify its generation. Prefer OEM, press-kit and enthusiast references. Return JSON only.`;

  const reserved = await tryReserve("anthropic");
  if (!reserved.ok) {
    return {
      parsed: null, cited_urls: [], raw_text: "", model: MODEL,
      stop_reason: null, web_search_error: null, error: `budget: ${reserved.reason}`,
    };
  }

  let resp;
  try {
    resp = await client().messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: AI_GEN_SYSTEM,
      messages: [{ role: "user", content: prompt }],
      tools: [{ type: WEB_SEARCH_TOOL_TYPE, name: "web_search", max_uses: 3 }],
    });
  } catch (e) {
    return {
      parsed: null, cited_urls: [], raw_text: "", model: MODEL,
      stop_reason: null, web_search_error: null,
      error: `client: ${(e as Error).name}`,
    };
  }

  let text = "";
  const citations: string[] = [];
  let webErr: string | null = null;
  for (const block of resp.content as unknown as Array<Record<string, unknown>>) {
    const bt = block.type;
    if (bt === "text") {
      text += (block.text as string) || "";
      const cits = (block.citations as Array<{ url?: string }> | undefined) || [];
      for (const c of cits) if (c.url) citations.push(c.url);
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
    error: parsed ? null : "parse_failure",
  };
}
