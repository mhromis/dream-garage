// Livery switcher chip (D40). Clicking cycles Martini -> M Stripe ->
// Le Mans GT and persists via the LiveryProvider's localStorage.
// Slanted ink chip with three stripe swatches on the right so the
// current livery reads at a glance.

"use client";

import { useLivery } from "./LiveryProvider";
import { LIVERIES, LIVERY_LABELS } from "@/lib/design/livery";

export function LiverySwitcher() {
  const { livery, setLivery } = useLivery();
  const nextIndex = (LIVERIES.indexOf(livery) + 1) % LIVERIES.length;
  const next = LIVERIES[nextIndex];

  return (
    <button
      type="button"
      onClick={() => setLivery(next)}
      title={`Switch livery (next: ${LIVERY_LABELS[next]})`}
      className="flex items-center gap-2 px-[14px] py-[6px] font-[family-name:var(--font-display)] text-[13px] font-semibold text-white"
      style={{ background: "var(--ink)", transform: "skewX(-12deg)" }}
    >
      <span className="inline-flex items-center gap-2" style={{ transform: "skewX(12deg)" }}>
        <span className="inline-flex gap-[2px]" aria-hidden="true">
          <span className="block h-[12px] w-[4px]" style={{ background: "var(--s1)" }} />
          <span className="block h-[12px] w-[4px]" style={{ background: "var(--s2)" }} />
          <span className="block h-[12px] w-[4px]" style={{ background: "var(--s3)" }} />
        </span>
        <span>{LIVERY_LABELS[livery].toUpperCase()}</span>
      </span>
    </button>
  );
}
