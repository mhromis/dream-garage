// DELETE /api/garage/history/<id>
// Deletes a saved submission. The Supabase delete cascades to the
// submission's score and car-score rows (migration 0005 FK on delete
// cascade). No draft state is touched.

import "server-only";
import { NextResponse } from "next/server";
import { supabaseHistoryStore } from "@/lib/history/supabase";

type RouteParams = { params: Promise<{ id: string }> };

export async function DELETE(_req: Request, { params }: RouteParams) {
  const { id } = await params;
  if (!id) return NextResponse.json({ error: "id_required" }, { status: 400 });
  try {
    await supabaseHistoryStore.deleteSubmission(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: `delete_failed: ${(e as Error).message}` }, { status: 500 });
  }
}
