// Public intake entry: runLink(url). Orchestrates M0 (resolve) + M1 (URL) +
// M2 (parse) in a single fetch, as required by the spec. Dry-run returns
// what would be fetched without any network call.

import { extractFromHtml, extractFromUrl } from "./extract";
import { classifyBlock, fetchWithRedirects, type FetchOptions } from "./fetch";
import { isForbidden, pickSite } from "./sites";
import { emptyResult, type IntakeResult } from "./types";

export interface RunOptions extends FetchOptions {
  dryRun?: boolean;
}

export interface DetailedRun {
  result: IntakeResult;
  html: string;         // final response body ("" on dry-run / error / blocked)
}

export async function runLink(url: string, opts: RunOptions = {}): Promise<IntakeResult> {
  return (await runLinkDetailed(url, opts)).result;
}

export async function runLinkDetailed(url: string, opts: RunOptions = {}): Promise<DetailedRun> {
  const result = emptyResult(url);
  result.site = pickSite(url);

  if (isForbidden(result.site)) {
    result.manualOnly = true;
    result.blocked = true;
    result.errors.push("manual_only");
    return { result, html: "" };
  }

  // M1 can succeed with no network. Try it even in dry-run.
  const urlCands = extractFromUrl(url);
  if (urlCands.length > 0) {
    result.vin = urlCands[0].vin;
    result.vinValidated = urlCands[0].valid;
    result.vinCandidates = urlCands.length;
    result.vinAmbiguous = urlCands.length > 1;
    result.method = "M1_url";
  }

  if (opts.dryRun) {
    return { result, html: "" };
  }

  const net = await fetchWithRedirects(url, opts);
  result.finalUrl = net.finalUrl;
  result.redirectHops = net.redirectHops;
  result.httpStatus = net.status;
  result.latencyMs = net.latencyMs;
  result.manualOnly = net.manualOnly;
  for (const e of net.errors) result.errors.push(e);

  if (net.manualOnly) {
    result.blocked = true;
    return { result, html: "" };
  }

  if (!net.html) {
    const verdict = classifyBlock(net.status, "", false);
    result.blocked = verdict.blocked;
    result.suspectedBlock = verdict.suspectedBlock;
    return { result, html: "" };
  }

  // Hard block on 403/429: skip extraction entirely. Challenge bodies
  // frequently contain 17-character alnum tokens (DataDome tokens,
  // base64-encoded SVG payloads) that would otherwise masquerade as VINs
  // even when the extractor is restricted to URL + labeled fields, because
  // the URL VIN scan could match query params on the final URL. Keep M1's
  // decision, but do not run M2 on the body.
  if (net.status === 403 || net.status === 429) {
    const verdict = classifyBlock(net.status, net.html, false);
    result.blocked = verdict.blocked;
    result.suspectedBlock = verdict.suspectedBlock;
    return { result, html: net.html };
  }

  const extracted = extractFromHtml(result.finalUrl, net.html);

  // If M1 did not find a VIN, use M2's choice.
  if (!result.vin && extracted.vin) {
    result.vin = extracted.vin;
    result.vinValidated = extracted.vinValidated;
    result.method = "M2_html";
  }

  result.vinCandidates = Math.max(result.vinCandidates, extracted.vinCandidates.length);
  result.vinAmbiguous = result.vinAmbiguous || extracted.vinAmbiguous;
  result.price = extracted.price;
  result.priceRaw = extracted.priceRaw;
  result.miles = extracted.miles;
  result.color = extracted.color;
  result.title = extracted.title;

  const extractedAnything = !!(result.vin || result.price || result.title);
  const verdict = classifyBlock(net.status, net.html, extractedAnything);
  result.blocked = verdict.blocked;
  result.suspectedBlock = verdict.suspectedBlock;

  return { result, html: net.html };
}

export type { IntakeResult } from "./types";
