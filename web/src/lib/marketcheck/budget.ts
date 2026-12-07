// Marketcheck call budget: 25/day and 400/month (per CLAUDE.md §11).
// Persisted to outputs/budget/marketcheck.json (gitignored). Every
// live call reserves a slot before firing; a cache hit never
// reserves.

import "server-only";
import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { REPO_ROOT } from "../paths";

export const BUDGET_DIR = path.join(REPO_ROOT, "outputs", "budget");
export const BUDGET_FILE = path.join(BUDGET_DIR, "marketcheck.json");

export const DAILY_CAP = 25;
export const MONTHLY_CAP = 400;

export interface BudgetState {
  day: string;         // YYYY-MM-DD
  month: string;       // YYYY-MM
  callsToday: number;
  callsThisMonth: number;
}

export function emptyBudget(now: Date = new Date()): BudgetState {
  return {
    day: toDay(now),
    month: toMonth(now),
    callsToday: 0,
    callsThisMonth: 0,
  };
}

export function toDay(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export function toMonth(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function rollover(state: BudgetState, now: Date): BudgetState {
  const day = toDay(now);
  const month = toMonth(now);
  const callsToday = state.day === day ? state.callsToday : 0;
  const callsThisMonth = state.month === month ? state.callsThisMonth : 0;
  return { day, month, callsToday, callsThisMonth };
}

export interface ReserveOk { ok: true; state: BudgetState }
export interface ReserveDenied { ok: false; cap: "daily" | "monthly"; state: BudgetState }
export type ReserveResult = ReserveOk | ReserveDenied;

export function reserveInState(state: BudgetState, now: Date): ReserveResult {
  const rolled = rollover(state, now);
  if (rolled.callsThisMonth >= MONTHLY_CAP) return { ok: false, cap: "monthly", state: rolled };
  if (rolled.callsToday >= DAILY_CAP) return { ok: false, cap: "daily", state: rolled };
  return {
    ok: true,
    state: {
      ...rolled,
      callsToday: rolled.callsToday + 1,
      callsThisMonth: rolled.callsThisMonth + 1,
    },
  };
}

export async function readBudget(now: Date = new Date()): Promise<BudgetState> {
  if (!existsSync(BUDGET_FILE)) return emptyBudget(now);
  try {
    const raw = await readFile(BUDGET_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return emptyBudget(now);
    const s = parsed as Partial<BudgetState>;
    if (typeof s.day !== "string" || typeof s.month !== "string"
      || typeof s.callsToday !== "number" || typeof s.callsThisMonth !== "number") {
      return emptyBudget(now);
    }
    return rollover(s as BudgetState, now);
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

export async function tryReserve(now: Date = new Date()): Promise<ReserveResult> {
  const current = await readBudget(now);
  const result = reserveInState(current, now);
  if (result.ok) await writeBudget(result.state);
  return result;
}

export async function statusSnapshot(now: Date = new Date()): Promise<{
  remainingToday: number; remainingThisMonth: number;
}> {
  const s = await readBudget(now);
  return {
    remainingToday: Math.max(0, DAILY_CAP - s.callsToday),
    remainingThisMonth: Math.max(0, MONTHLY_CAP - s.callsThisMonth),
  };
}
