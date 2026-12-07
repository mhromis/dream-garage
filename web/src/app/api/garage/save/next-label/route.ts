// GET /api/garage/save/next-label?challengeId=<uuid>
// Returns { label: "Attempt N" } where N = (existing submissions for
// the challenge) + 1. If challengeId is missing or unknown, N = 1.

import "server-only";
import { NextResponse } from "next/server";
import { supabaseHistoryStore } from "@/lib/history/supabase";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("challengeId");
  let n = 1;
  if (id) {
    try {
      const subs = await supabaseHistoryStore.listSubmissionsByChallenge(id);
      n = subs.length + 1;
    } catch {
      n = 1;
    }
  }
  return NextResponse.json({ label: `Attempt ${n}` });
}
