// Anthropic call budget. Twin of spikes/spike_3/budget.py.
//
// Counter persisted to outputs/budget/anthropic.json (gitignored).
// 100 calls / UTC day, 500 / UTC month. UTC rollover matches the
// Python module. Reserve-before-call; a failed call does not refund.

import "server-only";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { REPO_ROOT } from "../paths";

export const BUDGET_DIR = path.join(REPO_ROOT, "outputs", "budget");

export const CAPS = {
  anthropic:   { day: 100, month: 500 },
  marketcheck: { day:  25, month: 400 },
  autodev:     { day:  25, month: 800 },
} as const;
export type Provider = keyof typeof CAPS;

export interface BudgetState {
  day: string;        // YYYY-MM-DD, UTC
  month: string;      // YYYY-MM, UTC
  callsToday: number;
  callsThisMonth: number;
}

function utcNow(): Date { return new Date(); }
function utcDay(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}
function utcMonth(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function filePath(provider: Provider): string {
  return path.join(BUDGET_DIR, `${provider}.json`);
}

export async function read(provider: Provider): Promise<BudgetState> {
  const now = utcNow();
  const fp = filePath(provider);
  if (!existsSync(fp)) {
    return { day: utcDay(now), month: utcMonth(now), callsToday: 0, callsThisMonth: 0 };
  }
  let raw: string;
  try { raw = await readFile(fp, "utf-8"); }
  catch { return { day: utcDay(now), month: utcMonth(now), callsToday: 0, callsThisMonth: 0 }; }
  let parsed: Partial<BudgetState>;
  try { parsed = JSON.parse(raw); }
  catch { return { day: utcDay(now), month: utcMonth(now), callsToday: 0, callsThisMonth: 0 }; }
  const today = utcDay(now);
  const thisMonth = utcMonth(now);
  return {
    day: today,
    month: thisMonth,
    callsToday: parsed.day === today ? (parsed.callsToday ?? 0) : 0,
    callsThisMonth: parsed.month === thisMonth ? (parsed.callsThisMonth ?? 0) : 0,
  };
}

async function write(provider: Provider, state: BudgetState): Promise<void> {
  await mkdir(BUDGET_DIR, { recursive: true });
  const fp = filePath(provider);
  const tmp = `${fp}.tmp-${process.pid}-${Date.now()}`;
  await writeFile(tmp, JSON.stringify(state, null, 2));
  await rename(tmp, fp);
}

export interface BudgetStatus {
  callsToday: number;
  remainingToday: number;
  callsThisMonth: number;
  remainingThisMonth: number;
  dailyCap: number;
  monthlyCap: number;
}

export async function status(provider: Provider): Promise<BudgetStatus> {
  const caps = CAPS[provider];
  const s = await read(provider);
  return {
    callsToday: s.callsToday,
    remainingToday: Math.max(0, caps.day - s.callsToday),
    callsThisMonth: s.callsThisMonth,
    remainingThisMonth: Math.max(0, caps.month - s.callsThisMonth),
    dailyCap: caps.day,
    monthlyCap: caps.month,
  };
}

export async function tryReserve(provider: Provider): Promise<{ ok: boolean; reason: string }> {
  const caps = CAPS[provider];
  const s = await read(provider);
  if (s.callsThisMonth >= caps.month) return { ok: false, reason: `monthly cap reached (${caps.month})` };
  if (s.callsToday >= caps.day) return { ok: false, reason: `daily cap reached (${caps.day})` };
  const next: BudgetState = {
    ...s,
    callsToday: s.callsToday + 1,
    callsThisMonth: s.callsThisMonth + 1,
  };
  await write(provider, next);
  return { ok: true, reason: "ok" };
}
