// POST /api/verify-price { vin, pageLinkHost? } -> { ok, patch? , error? }
// Does NOT persist garage.json. Returns a PricePatch the client
// applies in memory and then PUTs via /api/garage.

import { NextResponse } from "next/server";
import { isVinFormat, validateVinCheckDigit } from "@/lib/intake/vin";
import { verifyPrice } from "@/lib/marketcheck/verify";
import { buildPricePatch } from "@/lib/marketcheck/apply";
import type { Car } from "@/lib/car/types";

interface Body {
  vin?: string;
  pageLinkHost?: string;
  car?: Car;   // the current slot car, so we can run buildPricePatch against it
}

export async function POST(req: Request) {
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ ok: false, error: "bad_json" }, { status: 400 });
  }
  const vin = (body.vin ?? "").toUpperCase();
  if (!isVinFormat(vin) || !validateVinCheckDigit(vin)) {
    return NextResponse.json({ ok: false, error: "vin_invalid" }, { status: 400 });
  }
  if (!body.car || body.car.vin !== vin) {
    return NextResponse.json({ ok: false, error: "car_mismatch" }, { status: 400 });
  }

  const verify = await verifyPrice({
    vin,
    pageLinkHost: body.pageLinkHost ?? null,
  });
  if (!verify.ok) {
    const e = verify.error;
    if (e.kind === "marketcheck_disabled") {
      return NextResponse.json({ ok: false, error: "marketcheck_disabled" }, { status: 503 });
    }
    if (e.kind === "cap_reached") {
      return NextResponse.json({ ok: false, error: "cap_reached", cap: e.cap }, { status: 429 });
    }
    return NextResponse.json({ ok: false, error: "fetch_failed" }, { status: 502 });
  }

  const patch = buildPricePatch(body.car, verify.result);
  return NextResponse.json({
    ok: true,
    patch,
    record: verify.result.record,
    cached: verify.result.cached,
    endpoint: verify.result.endpoint,
    listingInactive: verify.result.listingInactive,
  });
}
