// Normalize a wishlist "pin" value (Wikimedia Commons file URL or a
// "File:..." title) to a canonical "File:<name>" title the Commons
// API accepts as a `titles=` parameter.

export function normalizePinTitle(pin: string): string {
  const s = pin.trim();
  if (!s) return "";
  if (/^file:/i.test(s)) return s.replace(/^file:/i, "File:");
  try {
    const u = new URL(s);
    const t = u.searchParams.get("title");
    if (t && /^file:/i.test(t)) return t.replace(/^file:/i, "File:");
    const m = u.pathname.match(/\/wiki\/(File:[^/]+)$/i);
    if (m) return decodeURIComponent(m[1]).replace(/^file:/i, "File:");
    const sp = u.pathname.match(/\/wiki\/Special:FilePath\/(.+)$/i);
    if (sp) return "File:" + decodeURIComponent(sp[1]);
  } catch {
    // not a URL; treat as a bare filename
  }
  return "File:" + s;
}
