// Reading state: filled-card frame with the livery stripes sweeping
// behind a "READING…" overlay on the navy image panel. Matches the
// 170px image-panel height of the filled card so the layout doesn't
// jump on completion.

"use client";

export function ReadingBay({ index }: { index: number }) {
  const label = `BAY ${String(index + 1).padStart(2, "0")}`;
  return (
    <article
      className="flex flex-col bg-white"
      style={{
        border: "1.5px solid var(--ink)",
        clipPath: "polygon(0 0, calc(100% - 28px) 0, 100% 28px, 100% 100%, 0 100%)",
      }}
    >
      <div className="relative h-[170px] w-full overflow-hidden" style={{ background: "var(--ink)" }}>
        <div
          className="dg-stripe-sweep pointer-events-none absolute inset-x-[-40px] top-[74px] flex flex-col gap-1"
          style={{ transform: "skewY(-6deg)" }}
          aria-hidden="true"
        >
          <div className="h-[10px]" style={{ background: "var(--s1)" }} />
          <div className="h-[10px]" style={{ background: "var(--s2)" }} />
          <div className="h-[10px]" style={{ background: "var(--s3)" }} />
        </div>
        <span className="absolute left-3.5 top-3 z-10 font-[family-name:var(--font-display)] text-[13px] font-bold tracking-[0.08em] text-white">
          {label}
        </span>
        <span className="absolute inset-0 z-10 flex items-center justify-center font-[family-name:var(--font-display)] text-[20px] font-bold italic uppercase tracking-[0.15em] text-white">
          Reading…
        </span>
      </div>

      <div className="flex min-h-[200px] flex-col gap-3 px-[18px] py-4">
        <div className="h-5 w-32 bg-[color:var(--stat)]" />
        <div className="h-7 w-48 bg-[color:var(--stat)]" />
        <div className="grid grid-cols-3 gap-1.5">
          <div className="h-[46px] bg-[color:var(--stat)]" />
          <div className="h-[46px] bg-[color:var(--stat)]" />
          <div className="h-[46px] bg-[color:var(--stat)]" />
        </div>
        <div className="mt-auto h-7 w-40 bg-[color:var(--stat)]" />
      </div>
    </article>
  );
}
