// GET /api/images/manifest -> the current image-bank manifest, so the
// client can pick an entry synchronously after the one-time load.

import { NextResponse } from "next/server";
import { readManifest } from "@/lib/images/manifest";

export async function GET() {
  const manifest = await readManifest();
  return NextResponse.json(manifest, {
    headers: { "Cache-Control": "no-store" },
  });
}
