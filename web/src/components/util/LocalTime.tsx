// Renders an ISO UTC timestamp. Server: shows the ISO text (stable
// for SSR). Client: swaps to the browser's local-time string on mount.
// Hydration-safe because the first render matches the server.

"use client";

import { useEffect, useState } from "react";

export function LocalTime({ iso }: { iso: string }) {
  const [text, setText] = useState(iso);
  useEffect(() => {
    try { setText(new Date(iso).toLocaleString()); }
    catch { /* keep ISO */ }
  }, [iso]);
  return <time dateTime={iso}>{text}</time>;
}
