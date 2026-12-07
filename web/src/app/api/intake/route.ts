// POST /api/intake -> Car JSON.
// Body: { input: string, vin?: string }
//   input: either a listing URL (http/https) or a 17-char VIN
//   vin: optional VIN override after a block (D39)

import "server-only";
import { NextResponse } from "next/server";
import { runIntake } from "@/lib/pipeline/intake";
import { validateInput, validateVin } from "@/lib/pipeline/guard";

export async function POST(req: Request) {
  let body: unknown;
  try { body = await req.json(); }
  catch { return NextResponse.json({ errors: ["body_not_json"] }, { status: 400 }); }

  const input = (body as { input?: string } | null)?.input ?? "";
  const vin = (body as { vin?: string } | null)?.vin;

  const inOk = validateInput(input);
  if (!inOk.ok) return NextResponse.json({ errors: [inOk.error] }, { status: 400 });
  const vinOk = validateVin(vin);
  if (!vinOk.ok) return NextResponse.json({ errors: [vinOk.error] }, { status: 400 });

  try {
    const result = await runIntake({ input, vinOverride: vinOk.vin });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ errors: [`pipeline_failed: ${(e as Error).message}`] }, { status: 500 });
  }
}
