// LiveryProvider: reads the chosen livery from localStorage after mount
// and sets <html data-livery="...">. Globals.css flips --s1/--s2/--s3
// per attribute, so this component itself emits nothing visible. A
// switcher UI lands in commit 5f; for now the hook is exported so a
// temporary chip or dev tool can drive it.

"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_LIVERY, isLivery, LIVERY_STORAGE_KEY, type Livery } from "@/lib/design/livery";

interface LiveryContextValue {
  livery: Livery;
  setLivery: (l: Livery) => void;
}

const LiveryContext = createContext<LiveryContextValue>({
  livery: DEFAULT_LIVERY,
  setLivery: () => {},
});

export function LiveryProvider({ children }: { children: React.ReactNode }) {
  const [livery, setLiveryState] = useState<Livery>(DEFAULT_LIVERY);

  useEffect(() => {
    let stored: string | null = null;
    try { stored = window.localStorage.getItem(LIVERY_STORAGE_KEY); } catch { /* private mode etc. */ }
    if (isLivery(stored)) setLiveryState(stored);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-livery", livery);
  }, [livery]);

  const setLivery = useCallback((l: Livery) => {
    setLiveryState(l);
    try { window.localStorage.setItem(LIVERY_STORAGE_KEY, l); } catch { /* ignore */ }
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
