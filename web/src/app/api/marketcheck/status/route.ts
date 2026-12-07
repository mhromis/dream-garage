// GET /api/marketcheck/status -> { enabled, remainingToday, remainingThisMonth }
// Lets the UI hide the Verify button when the key is missing or caps
// have been hit. Does NOT reveal the key or the raw counter file.

import { NextResponse } from "next/server";
import { isEnabled } from "@/lib/marketcheck/client";
import { statusSnapshot, DAILY_CAP, MONTHLY_CAP } from "@/lib/marketcheck/budget";

export async function GET() {
  const enabled = isEnabled();
  const snap = await statusSnapshot();
  return NextResponse.json({
    enabled,
    liveCalls: process.env.LIVE_CALLS === "1",
    dailyCap: DAILY_CAP,
    monthlyCap: MONTHLY_CAP,
    remainingToday: snap.remainingToday,
    remainingThisMonth: snap.remainingThisMonth,
  }, { headers: { "Cache-Control": "no-store" } });
}
