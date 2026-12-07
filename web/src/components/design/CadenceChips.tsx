// Ghost chips: WEEKLY (filled) + DAILY · 1 CAR (outlined). No behavior
// in v0.1 — placeholders for the cadence selector decided later.

export function CadenceChips() {
  return (
    <div className="flex gap-2 font-[family-name:var(--font-display)] text-[13px] font-semibold">
      <span
        className="px-[14px] py-[6px] text-white"
        style={{ background: "var(--ink)", transform: "skewX(-12deg)" }}
      >
        <span className="inline-block" style={{ transform: "skewX(12deg)" }}>WEEKLY</span>
      </span>
      <span
        className="border bg-white px-[14px] py-[6px] text-[color:var(--ink)]"
        style={{ borderColor: "var(--ink)", borderWidth: 1.5, transform: "skewX(-12deg)" }}
      >
        <span className="inline-block" style={{ transform: "skewX(12deg)" }}>DAILY · 1 CAR</span>
      </span>
    </div>
  );
}
