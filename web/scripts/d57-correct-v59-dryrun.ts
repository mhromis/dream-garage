// D57 CORR-B: one live AI call to re-estimate horsepower for variant 59
// (2008 Pontiac G8 "Base") using the engine-aware prompt. Prints the raw
// AI response and the dry-run diff. Writes nothing.
//
// Inputs are sourced, not typed:
//   - vPIC engine (cyl 8, displ 4.6, model "LD8 V-Shaped")
//     from variants.id=59 (read via Supabase admin earlier).
//   - EPA engine (cyl 8, displ 6.0, trans "SA6" from "Automatic (S6)")
//     from EPA fueleconomy.gov vehicle id 25112.
// New horsepower + trim_for_engine come from the AI response, not here.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPrompt, type AiEstimateInput, type AiEstimateParsed } from "../src/lib/catalog/aiEstimate";
import Anthropic from "@anthropic-ai/sdk";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Local-only env loader, same pattern as scripts/preflight-g8.ts. Never
// logs values. Only promotes the one key we need into process.env.
(function loadAnthropicKey() {
  const envPath = path.join(__dirname, "..", ".env.local");
  if (!existsSync(envPath)) throw new Error("web/.env.local not found");
  if (process.env.ANTHROPIC_KEY?.trim()) return;
  const text = readFileSync(envPath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*ANTHROPIC_KEY\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let v = m[1];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env.ANTHROPIC_KEY = v;
    return;
  }
})();

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 2048;

const STORED = {
  id: 59,
  year: 2008,
  make: "PONTIAC",
  model_family: "G8",
  trim: "Base",
  horsepower: 256,
  cylinders: 8,
  displacement_l: 4.6,
  engine: "LD8 V-Shaped",
};

const INPUT: AiEstimateInput = {
  year: STORED.year,
  make: STORED.make,
  model: STORED.model_family,
  trim: STORED.trim,
  engine_hint: {
    cylinders: 8,
    displacementL: 6.0,
    transmission_code: "SA6",
    confidence: "confident",
  },
  vpic_engine: {
    cylinders: STORED.cylinders,
    displacementL: STORED.displacement_l,
    engineModel: STORED.engine,
  },
};

interface Block { type: string; [k: string]: unknown }

function extractJson(text: string): AiEstimateParsed | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)) as AiEstimateParsed; } catch { return null; }
}

async function main() {
  const key = process.env.ANTHROPIC_KEY;
  if (!key) throw new Error("ANTHROPIC_KEY missing in env");
  const client = new Anthropic({ apiKey: key });

  const prompt = buildPrompt(INPUT);
  console.log("=== Prompt sent to Anthropic (model=" + MODEL + ") ===");
  console.log(prompt);
  console.log("\n=== Firing one call ===\n");

  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    tools: [{ type: "web_search_20250305" as const, name: "web_search", max_uses: 3 }],
    messages: [{ role: "user", content: prompt }],
  });

  let text = "";
  const citations: string[] = [];
  let webErr: string | null = null;
  for (const block of resp.content as unknown as Block[]) {
    if (block.type === "text") {
      text += (block.text as string) || "";
    } else if (block.type === "web_search_tool_result") {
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

  console.log("=== Raw response text ===");
  console.log(text);
  console.log("\n=== Parsed ===");
  console.log("horsepower         :", parsed?.horsepower);
  console.log("trim_for_engine    :", parsed?.trim_for_engine);
  console.log("ai_self_confidence :", parsed?.confidence);
  console.log("engine_configuration:", parsed?.engine_configuration);
  console.log("aspiration          :", parsed?.aspiration);
  console.log("drivetrain          :", parsed?.drivetrain);
  console.log("notes              :", parsed?.notes);
  console.log("citations          :");
  for (const u of citations) console.log("  -", u);
  console.log("web_search_error   :", webErr);
  console.log("stop_reason        :", resp.stop_reason);

  // -------- Dry-run diff (no write) --------
  const engineCfg = parsed?.engine_configuration ?? "v";
  const newEngineLabel = `${(6.0).toFixed(1)}L V${8}`; // from EPA 25112 displ + cyl; cfg "v" => "V8"
  console.log("\n=== Dry-run diff for variants.id=59 (NO WRITE) ===\n");
  console.log("| field                    | old (stored)                 | new                              | source                                          |");
  console.log("|--------------------------|------------------------------|----------------------------------|-------------------------------------------------|");
  console.log(`| displacement_l           | ${STORED.displacement_l}                          | 6.0                              | EPA fueleconomy.gov vehicle id 25112             |`);
  console.log(`| cylinders                | ${STORED.cylinders}                            | 8                                | EPA fueleconomy.gov vehicle id 25112             |`);
  console.log(`| engine                   | ${JSON.stringify(STORED.engine)}            | ${JSON.stringify(newEngineLabel)}                         | buildEngineLabel(resolved displ+cyl+cfg)         |`);
  console.log(`| horsepower               | ${STORED.horsepower}                          | ${parsed?.horsepower ?? "NULL"}                              | ai_web_estimate (this one AI call, D57 prompt)   |`);
  console.log(`| engine_configuration     | (v)                          | ${JSON.stringify(engineCfg)}                              | ai_web_estimate (same AI call)                   |`);
  console.log(`| trim (identity, unchanged) | ${JSON.stringify(STORED.trim)}                       | ${JSON.stringify(STORED.trim)}                           | unchanged (identity key)                         |`);
  console.log(`| provenance.trim.ai_trim_for_engine | null               | ${JSON.stringify(parsed?.trim_for_engine ?? null)}                             | ai_web_estimate (same AI call)                   |`);
  console.log(`| provenance.trim.check_me | false                        | true                             | D57 (vpic_engine_conflict)                       |`);
  console.log(`| provenance.trim.reason   | null                         | "vpic_engine_conflict"           | D57                                             |`);
  console.log(`| provenance.trim.vpic_engine | n/a                       | {cyl:8, displ:4.6, engineModel:"LD8 V-Shaped"} | from variants.id=59 (pre-correction) |`);
  console.log(`| provenance.trim.epa_engine  | n/a                       | {cyl:8, displ:6.0}               | EPA fueleconomy.gov vehicle id 25112             |`);
  console.log(`| provenance.trim.engine_source | n/a                     | "epa_override"                   | D57 resolveEngine()                              |`);
  console.log(`| provenance.horsepower    | {source:"ai_web_estimate", confidence:"low", check_me:true, ...} | {source:"ai_web_estimate", confidence:"low", ai_self_confidence:${JSON.stringify(parsed?.confidence)}, check_me:true, citations:[...]} | ai_web_estimate (this AI call)          |`);

  console.log("\nNo UPDATE or INSERT performed. Awaiting your OK before the real run.");
}

main().catch((e) => { console.error(e); process.exit(1); });
