// carimage.dev soft budget (D42). Per-UTC-month distinct combos of
// (vehicleId, colorPreset, view). A combo already used this month is
// always allowed because the upstream call is free for it. A new
// combo is denied when the count is at or above SOFT_CAP.
//
// Persisted to outputs/budget/carimage.json (gitignored). Writes are
// atomic (tmp file + rename), the same pattern as Marketcheck.

import "server-only";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../paths";

export const BUDGET_DIR = path.join(REPO_ROOT, "outputs", "budget");
export const BUDGET_FILE = path.join(BUDGET_DIR, "carimage.json");

export const SOFT_CAP = 90;

export interface BudgetState {
  month: string;              // YYYY-MM (UTC)
  combos: string[];           // "vehicleId|color|view", sorted on write
  lastUsed: number | null;    // X-Vehicle-Images-Used (upstream)
  lastIncluded: number | null;// X-Vehicle-Images-Included (upstream)
}

export function emptyBudget(now: Date = new Date()): BudgetState {
  return { month: toMonth(now), combos: [], lastUsed: null, lastIncluded: null };
}

export function toMonth(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function comboKey(vehicleId: string, color: string | null, view: string): string {
  return `${vehicleId}|${color ?? ""}|${view}`;
}

export function rollover(state: BudgetState, now: Date): BudgetState {
  const month = toMonth(now);
  if (state.month === month) return state;
  return { month, combos: [], lastUsed: null, lastIncluded: null };
}

export type ReserveResult =
  | { ok: true; alreadyUsed: boolean; state: BudgetState }
  | { ok: false; cap: "monthly"; state: BudgetState };

export function reserveInState(state: BudgetState, combo: string, now: Date): ReserveResult {
  const rolled = rollover(state, now);
  if (rolled.combos.includes(combo)) {
    return { ok: true, alreadyUsed: true, state: rolled };
  }
  if (rolled.combos.length >= SOFT_CAP) {
    return { ok: false, cap: "monthly", state: rolled };
  }
  return {
    ok: true,
    alreadyUsed: false,
    state: { ...rolled, combos: [...rolled.combos, combo].sort() },
  };
}

export function recordHeaders(state: BudgetState, used: number | null, included: number | null): BudgetState {
  return {
    ...state,
    lastUsed: used ?? state.lastUsed,
    lastIncluded: included ?? state.lastIncluded,
  };
}

export async function readBudget(now: Date = new Date()): Promise<BudgetState> {
  if (!existsSync(BUDGET_FILE)) return emptyBudget(now);
  try {
    const raw = await readFile(BUDGET_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyBudget(now);
    const s = parsed as Partial<BudgetState>;
    if (typeof s.month !== "string" || !Array.isArray(s.combos)) return emptyBudget(now);
    return rollover({
      month: s.month,
      combos: s.combos.filter((c): c is string => typeof c === "string"),
      lastUsed: typeof s.lastUsed === "number" ? s.lastUsed : null,
      lastIncluded: typeof s.lastIncluded === "number" ? s.lastIncluded : null,
    }, now);
  } catch {
    return emptyBudget(now);
  }
}

async function writeBudget(state: BudgetState): Promise<void> {
  await mkdir(BUDGET_DIR, { recursive: true });
  const tmp = `${BUDGET_FILE}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, JSON.stringify(state, null, 2));
  await rename(tmp, BUDGET_FILE);
}

// Reserve a combo and persist. Callers that get { ok: true } may fire
// the upstream call; { ok: false } means fall back silently.
export async function tryReserve(
  vehicleId: string, color: string | null, view: string, now: Date = new Date(),
): Promise<ReserveResult> {
  const current = await readBudget(now);
  const result = reserveInState(current, comboKey(vehicleId, color, view), now);
  if (result.ok) await writeBudget(result.state);
  return result;
}

export async function persistHeaders(used: number | null, included: number | null): Promise<void> {
  const current = await readBudget();
  await writeBudget(recordHeaders(current, used, included));
}

export async function statusSnapshot(now: Date = new Date()): Promise<{
  usedCombos: number; softCap: number; lastUsed: number | null; lastIncluded: number | null;
}> {
  const s = await readBudget(now);
  return { usedCombos: s.combos.length, softCap: SOFT_CAP, lastUsed: s.lastUsed, lastIncluded: s.lastIncluded };
}
