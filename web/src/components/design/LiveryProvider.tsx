// LiveryProvider: reads the chosen livery from localStorage after mount
// and sets <html data-livery="...">. Globals.css flips --s1/--s2/--s3
// per attribute, so this component itself emits nothing visible. A
// switcher UI lands in commit 5f; for now the hook is exported so a
// temporary chip or dev tool can drive it.

"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";
import { DEFAULT_LIVERY, isLivery, LIVERY_STORAGE_KEY, type Livery } from "@/lib/design/livery";

interface LiveryContextValue {
  livery: Livery;
  setLivery: (l: Livery) => void;
}

const LiveryContext = createContext<LiveryContextValue>({
  livery: DEFAULT_LIVERY,
  setLivery: () => {},
});

// The livery lives in localStorage; read it as an external store so the
// server render and hydration use the default and the client then
// switches, without a setState-in-effect. Same-tab writes notify via a
// custom event; other tabs via "storage".
const LIVERY_EVENT = "dg-livery-change";

function subscribe(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  window.addEventListener(LIVERY_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(LIVERY_EVENT, cb);
  };
}

function readLivery(): Livery {
  let stored: string | null = null;
  try { stored = window.localStorage.getItem(LIVERY_STORAGE_KEY); } catch { /* private mode etc. */ }
  return isLivery(stored) ? stored : DEFAULT_LIVERY;
}

export function LiveryProvider({ children }: { children: React.ReactNode }) {
  const livery = useSyncExternalStore(subscribe, readLivery, () => DEFAULT_LIVERY);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-livery", livery);
  }, [livery]);

  const setLivery = useCallback((l: Livery) => {
    try { window.localStorage.setItem(LIVERY_STORAGE_KEY, l); } catch { /* ignore */ }
    window.dispatchEvent(new Event(LIVERY_EVENT));
  }, []);

  return (
    <LiveryContext.Provider value={{ livery, setLivery }}>
      {children}
    </LiveryContext.Provider>
  );
}

export function useLivery(): LiveryContextValue {
  return useContext(LiveryContext);
}
