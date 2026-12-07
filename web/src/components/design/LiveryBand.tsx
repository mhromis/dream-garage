// 8px three-stripe band across the top of the page. Driven entirely
// by --s1/--s2/--s3, so switching the livery setting restyles this
// without a re-render.

export function LiveryBand() {
  return (
    <div className="flex h-2 w-full" aria-hidden="true">
      <div className="flex-1" style={{ background: "var(--s1)" }} />
      <div className="flex-1" style={{ background: "var(--s2)" }} />
      <div className="flex-1" style={{ background: "var(--s3)" }} />
    </div>
  );
}
