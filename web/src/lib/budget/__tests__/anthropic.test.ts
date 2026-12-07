// Anthropic budget tests. Uses a temp REPO_ROOT by monkeypatching the
// BUDGET_DIR via a per-test provider name is NOT enough (file path is
// derived from REPO_ROOT at import time). Instead we write directly to
// a temp file, flush it, and rely on the read/write functions using
// the real path. To keep tests isolated we use the per-test provider
// (we can only use the three defined providers, so each test uses
// 'autodev' which is unused elsewhere in the test suite, and resets
// it at the end).

import { describe, expect, it, afterEach, beforeEach } from "vitest";
import { existsSync } from "node:fs";
import { rm, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { BUDGET_DIR, CAPS, read, status, tryReserve } from "../anthropic";

const PROVIDER = "autodev" as const;
const FILE = path.join(BUDGET_DIR, `${PROVIDER}.json`);

async function reset() {
  if (existsSync(FILE)) await rm(FILE);
}

beforeEach(async () => { await reset(); });
afterEach(async () => { await reset(); });

describe("anthropic budget", () => {
  it("fresh file: zero counters", async () => {
    const s = await read(PROVIDER);
    expect(s.callsToday).toBe(0);
    expect(s.callsThisMonth).toBe(0);
  });

  it("reserve increments both counters", async () => {
    await tryReserve(PROVIDER);
    const s = await status(PROVIDER);
    expect(s.callsToday).toBe(1);
    expect(s.callsThisMonth).toBe(1);
    expect(s.remainingToday).toBe(CAPS[PROVIDER].day - 1);
  });

  it("rollover: a stale day resets callsToday but keeps month if same month", async () => {
    const now = new Date();
    const thisMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    // Write a state from yesterday (one UTC day earlier).
    const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yDay = `${y.getUTCFullYear()}-${String(y.getUTCMonth() + 1).padStart(2, "0")}-${String(y.getUTCDate()).padStart(2, "0")}`;
    await mkdir(BUDGET_DIR, { recursive: true });
    await writeFile(FILE, JSON.stringify({
      day: yDay, month: thisMonth, callsToday: 12, callsThisMonth: 12,
    }));
    const s = await read(PROVIDER);
    expect(s.callsToday).toBe(0);
    // Month counter only persists when yesterday's month equals today's.
    // In the (rare) case this test runs at the month boundary, both
    // counters reset; accept either.
    const sameMonth = y.getUTCMonth() === now.getUTCMonth() && y.getUTCFullYear() === now.getUTCFullYear();
    expect(s.callsThisMonth).toBe(sameMonth ? 12 : 0);
  });

  it("cap hit: tryReserve returns ok=false without incrementing", async () => {
    const cap = CAPS[PROVIDER].day;
    const now = new Date();
    const today = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}-${String(now.getUTCDate()).padStart(2, "0")}`;
    const thisMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
    await mkdir(BUDGET_DIR, { recursive: true });
    await writeFile(FILE, JSON.stringify({
      day: today, month: thisMonth, callsToday: cap, callsThisMonth: cap,
    }));
    const r = await tryReserve(PROVIDER);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain("daily cap");
    const s = await status(PROVIDER);
    expect(s.callsToday).toBe(cap);
  });

  it("malformed file: treated as zero state", async () => {
    await mkdir(BUDGET_DIR, { recursive: true });
    await writeFile(FILE, "{not json");
    const s = await read(PROVIDER);
    expect(s.callsToday).toBe(0);
    expect(s.callsThisMonth).toBe(0);
  });
});
