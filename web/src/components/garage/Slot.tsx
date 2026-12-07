// A single garage slot with all UI-only states (loading, needsVin,
// error). These states are not persisted; a reload returns the slot
// to empty unless it's filled. Each state is wrapped in a design-pass
// Bay (or the full Card for the filled and reading states) so the
// grid stays visually aligned.

"use client";

import { useState } from "react";
import { Card } from "./Card";
import { PasteBox } from "./PasteBox";
import { VinPrompt } from "./VinPrompt";
import { Bay } from "./Bay";
import { ReadingBay } from "./ReadingBay";
import { ErrorBay } from "./ErrorBay";
import { toCardView } from "@/lib/garage/cardView";
import type { FilledSlot } from "@/lib/garage/types";
import type { IntakeApiResponse } from "@/lib/garage/store";
import type { Car } from "@/lib/car/types";
import type { PricePatch } from "@/lib/marketcheck/apply";
import { applyPatch } from "@/lib/marketcheck/apply";

type Ui =
  | { kind: "empty" }
  | { kind: "loading"; input: string; vinOverride?: string }
  | { kind: "needsVin"; link: string; message: string }
  | { kind: "error"; message: string; retryInput?: string; retryVinOverride?: string };

interface Props {
  index: number;
  slot: FilledSlot | null;
  submit: (i: number, input: string, vinOverride?: string) => Promise<IntakeApiResponse & { duplicateOf?: number }>;
  clear: (i: number) => void;
  patchCar: (i: number, patch: Partial<Car>) => void;
  scoring?: import("@/lib/scoring/breakdown").CarBreakdown | null;
}

function friendlyError(errors: string[]): string {
  if (errors.includes("duplicate_vin")) return "That VIN is already in another slot.";
  if (errors.includes("vin_override_invalid")) return "That VIN isn't 17 valid characters.";
  if (errors.includes("vin_invalid")) return "That VIN doesn't pass the check digit.";
  if (errors.includes("intake_fetch_failed")) return "Couldn't fetch that link.";
  if (errors.includes("site_blocked")) return "This site blocks us.";
  if (errors.includes("manual_only")) return "This site can't be read automatically.";
  if (errors.includes("no_vin_on_page")) return "No VIN found on the page.";
  if (errors.length) return errors[0];
  return "Something went wrong.";
}

export function Slot({ index, slot, submit, clear, patchCar, scoring }: Props) {
  const [ui, setUi] = useState<Ui>({ kind: "empty" });

  const run = async (input: string, vinOverride?: string) => {
    setUi({ kind: "loading", input, vinOverride });
    try {
      const resp = await submit(index, input, vinOverride);
      if (resp.car) {
        setUi({ kind: "empty" });
        return;
      }
      if (resp.needsVin) {
        setUi({ kind: "needsVin", link: resp.link || input, message: friendlyError(resp.errors) });
        return;
      }
      setUi({
        kind: "error",
        message: friendlyError(resp.errors),
        retryInput: input,
        retryVinOverride: vinOverride,
      });
    } catch (e) {
      setUi({ kind: "error", message: (e as Error).message, retryInput: input, retryVinOverride: vinOverride });
    }
  };

  // Filled slots render the design-pass Card; the frame is on the Card itself.
  if (slot && slot.kind === "filled") {
    const view = toCardView(slot.car, scoring);
    const onVerifyPatch = (p: PricePatch) => {
      const next = applyPatch(slot.car, p);
      patchCar(index, {
        priceVerified: next.priceVerified,
        verifiedPrice: next.verifiedPrice,
        verifiedBy: next.verifiedBy,
        lastSeen: next.lastSeen,
        errors: next.errors,
      });
    };
    const onCommonness = (p: import("./CountButton").CommonnessPatch) => {
      const block = slot.car.catalog;
      if (!block) return;
      patchCar(index, {
        catalog: {
          ...block,
          commonness: {
            snapshotId: p.snapshotId,
            activeCount: p.activeCount,
            asOf: p.asOf,
            source: p.source,
            status: p.status,
            matchedBy: p.matchedBy,
          },
        },
      });
    };
    return (
      <Card
        view={view}
        car={slot.car}
        bayIndex={index}
        onPatch={onVerifyPatch}
        onCommonness={onCommonness}
        onRemove={() => clear(index)}
        onChange={() => { clear(index); setUi({ kind: "empty" }); }}
      />
    );
  }

  if (ui.kind === "loading") {
    return <ReadingBay index={index} />;
  }

  return (
    <Bay index={index}>
      {ui.kind === "empty" && (
        <PasteBox onAdd={(input) => run(input)} />
      )}

      {ui.kind === "needsVin" && (
        <VinPrompt
          originalLink={ui.link}
          message={ui.message}
          onSubmit={(vin) => run(ui.link, vin)}
          onCancel={() => setUi({ kind: "empty" })}
        />
      )}

      {ui.kind === "error" && (
        <ErrorBay
          message={ui.message}
          canRetry={!!ui.retryInput}
          onTryVin={() => setUi({
            kind: "needsVin",
            link: ui.retryInput || "",
            message: "Try the VIN instead.",
          })}
          onRetry={() => ui.retryInput && run(ui.retryInput, ui.retryVinOverride)}
          onCancel={() => setUi({ kind: "empty" })}
        />
      )}
    </Bay>
  );
}
