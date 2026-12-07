// Budget rollover and reserve logic. Pure functions; no I/O.

import { describe, expect, it } from "vitest";
import {
  DAILY_CAP, MONTHLY_CAP, emptyBudget, reserveInState, rollover, toDay, toMonth,
} from "../budget";

describe("budget date helpers", () => {
  it("formats day and month as YYYY-MM-DD / YYYY-MM in UTC", () => {
    const d = new Date(Date.UTC(2026, 10, 3, 23, 59, 59));
    expect(toDay(d)).toBe("2026-11-03");
    expect(toMonth(d)).toBe("2026-11");
  });
});

describe("rollover", () => {
  it("resets daily counter when the day changes", () => {
    const s = { day: "2026-11-02", month: "2026-11", callsToday: 10, callsThisMonth: 50 };
    const r = rollover(s, new Date(Date.UTC(2026, 10, 3, 1, 0, 0)));
    expect(r.day).toBe("2026-11-03");
    expect(r.callsToday).toBe(0);
    expect(r.callsThisMonth).toBe(50);
  });

  it("resets both counters when the month changes", () => {
    const s = { day: "2026-10-31", month: "2026-10", callsToday: 5, callsThisMonth: 300 };
    const r = rollover(s, new Date(Date.UTC(2026, 10, 1, 0, 0, 0)));
    expect(r.day).toBe("2026-11-01");
    expect(r.month).toBe("2026-11");
    expect(r.callsToday).toBe(0);
    expect(r.callsThisMonth).toBe(0);
  });

  it("leaves counters alone when day and month are unchanged", () => {
    const s = { day: "2026-11-03", month: "2026-11", callsToday: 3, callsThisMonth: 44 };
    const r = rollover(s, new Date(Date.UTC(2026, 10, 3, 12, 0, 0)));
    expect(r.callsToday).toBe(3);
    expect(r.callsThisMonth).toBe(44);
  });
});

describe("reserveInState", () => {
  const now = new Date(Date.UTC(2026, 10, 3));

  it("grants the first call from an empty budget", () => {
    const r = reserveInState(emptyBudget(now), now);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.state.callsToday).toBe(1);
      expect(r.state.callsThisMonth).toBe(1);
    }
  });

  it("denies when the daily cap is already met", () => {
    const s = { day: "2026-11-03", month: "2026-11", callsToday: DAILY_CAP, callsThisMonth: 50 };
    const r = reserveInState(s, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.cap).toBe("daily");
  });

  it("denies when the monthly cap is already met, even on a fresh day", () => {
    const fresh = new Date(Date.UTC(2026, 10, 4));
    const s = { day: "2026-11-03", month: "2026-11", callsToday: 10, callsThisMonth: MONTHLY_CAP };
    const r = reserveInState(s, fresh);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.cap).toBe("monthly");
  });

  it("monthly cap takes precedence over daily", () => {
    const s = { day: "2026-11-03", month: "2026-11", callsToday: DAILY_CAP, callsThisMonth: MONTHLY_CAP };
    const r = reserveInState(s, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.cap).toBe("monthly");
  });

  it("day rollover restores daily grants", () => {
    const yesterday = { day: "2026-11-02", month: "2026-11", callsToday: DAILY_CAP, callsThisMonth: DAILY_CAP };
    const r = reserveInState(yesterday, now);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.state.callsToday).toBe(1);
  });
});
