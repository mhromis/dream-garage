// Bay frame for non-filled slot states (empty / reading / needsVin /
// error). Matches the filled card's cut-corner clip so the grid stays
// visually aligned. Dashed 2px ink border for the non-reading states;
// reading uses the solid card frame and lets the sweep show through.

"use client";

export function Bay({
  index,
  tone = "dashed",
  children,
}: {
  index: number;
  tone?: "dashed" | "solid";
  children: React.ReactNode;
}) {
  const label = `BAY ${String(index + 1).padStart(2, "0")}`;
  const border = tone === "dashed" ? "2px dashed var(--ink)" : "1.5px solid var(--ink)";
  return (
    <article
      className="flex min-h-[420px] flex-col gap-3 bg-white p-5"
      style={{
        border,
        clipPath: "polygon(0 0, calc(100% - 28px) 0, 100% 28px, 100% 100%, 0 100%)",
      }}
    >
      <div className="font-[family-name:var(--font-display)] text-[13px] font-bold tracking-[0.1em] text-[color:var(--ink-muted)]">
        {label}
      </div>
      {children}
    </article>
  );
}
