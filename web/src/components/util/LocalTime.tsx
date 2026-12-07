// Renders an ISO UTC timestamp. Server: shows the ISO text (stable
// for SSR). Client: the browser's local-time string. useSyncExternalStore
// with a server snapshot keeps hydration safe (the first client render
// uses the server value) without a setState-in-effect.

"use client";

import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

function localString(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

export function LocalTime({ iso }: { iso: string }) {
  const text = useSyncExternalStore(noSubscribe, () => localString(iso), () => iso);
  return <time dateTime={iso}>{text}</time>;
}
