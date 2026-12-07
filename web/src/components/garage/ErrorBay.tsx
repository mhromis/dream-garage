// Error state for a bay (D40). Dashed frame, "COULDN'T READ THIS"
// headline in s3, plain-language reason, and three actions: TRY VIN
// (switches the bay to the VIN prompt), RETRY (re-runs the same
// input), and Clear.

"use client";

export function ErrorBay({
  message,
  canRetry,
  onTryVin,
  onRetry,
  onCancel,
}: {
  message: string;
  canRetry: boolean;
  onTryVin: () => void;
  onRetry: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-grow flex-col gap-3">
      <div className="font-[family-name:var(--font-display)] text-[30px] font-bold italic uppercase leading-[1]" style={{ color: "var(--s3)" }}>
        Couldn&apos;t
        <br />
        Read this
      </div>
      <p className="text-[14px] leading-[1.5] text-[color:var(--ink-soft)]">{message}</p>

      <div className="mt-auto flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onTryVin}
          className="h-11 px-5 font-[family-name:var(--font-display)] text-[13px] font-bold tracking-[0.1em] text-white"
          style={{
            background: "var(--s3)",
            clipPath: "polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)",
          }}
        >
          TRY VIN
        </button>
        {canRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="h-11 px-5 font-[family-name:var(--font-display)] text-[13px] font-bold tracking-[0.1em] text-[color:var(--ink)]"
            style={{
              background: "#ffffff",
              border: "1.5px solid var(--ink)",
              clipPath: "polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)",
            }}
          >
            RETRY
          </button>
        )}
        <button
          type="button"
          onClick={onCancel}
          className="ml-auto font-[family-name:var(--font-display)] text-[12px] uppercase tracking-[0.1em] text-[color:var(--ink-muted)] hover:text-[color:var(--ink)]"
        >
          Clear
        </button>
      </div>
    </div>
  );
}
