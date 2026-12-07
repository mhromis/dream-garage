// Slanted-tab nav for Garage / History (D40 style). The current tab is
// highlighted; the other is a plain link. Used by both /, /history and
// /garages/<id>.

import Link from "next/link";

export type NavCurrent = "garage" | "history";

export function NavTabs({ current }: { current: NavCurrent }) {
  return (
    <nav className="flex items-center gap-1">
      <Tab href="/" label="Garage" active={current === "garage"} />
      <Tab href="/history" label="History" active={current === "history"} />
    </nav>
  );
}

function Tab({ href, label, active }: { href: string; label: string; active: boolean }) {
  const bg = active ? "var(--ink)" : "transparent";
  const fg = active ? "white" : "var(--ink)";
  const border = active ? "var(--ink)" : "color-mix(in srgb, var(--ink) 30%, transparent)";
  return (
    <Link
      href={href}
      className="px-3 py-1 font-[family-name:var(--font-display)] text-[11px] font-bold tracking-[0.1em] uppercase"
      style={{ background: bg, color: fg, border: `1px solid ${border}`, transform: "skewX(-12deg)" }}
    >
      <span className="inline-block" style={{ transform: "skewX(12deg)" }}>{label}</span>
    </Link>
  );
}
