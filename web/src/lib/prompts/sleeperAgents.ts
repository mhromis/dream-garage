// Shared compile-time import of the Sleeper Agents v1 prompt config.
// Both server (loadPromptConfig at runtime for freshness) and the
// client use the JSON on disk as the single source of truth; this
// module gives client code a typed handle without a round-trip so
// the placeholder budget and title can't drift away from the JSON.

import raw from "../../../../data/prompts/sleeper-agents.v1.json";

export interface SleeperAgentsPrompt {
  prompt_id: string;
  title: string;
  blurb: string;
  scoring_version: string;
  budget: number;
}

export const SLEEPER_AGENTS: SleeperAgentsPrompt = {
  prompt_id: raw.prompt_id,
  title: raw.title,
  blurb: raw.blurb,
  scoring_version: raw.scoring_version,
  budget: raw.budget,
};
