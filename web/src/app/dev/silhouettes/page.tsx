// Dev-only preview for the body-style silhouette set. Not linked from
// anywhere in the app. Visit /dev/silhouettes to compare treatments
// (light on navy, dark on white, listing-color tint) and verify the
// NHTSA body-string -> BodyKey mapping with real test cars.

"use client";

import { Silhouette } from "@/components/design/Silhouette";
import { BODY_KEY_LIST, normalizeBodyKey, type BodyKey } from "@/lib/images/silhouette";
import { LIVERIES, LIVERY_LABELS, type Livery } from "@/lib/design/livery";
import { useLivery } from "@/components/design/LiveryProvider";

interface TestCar {
  label: string;
  bodyClass: string;
  color: string;
}

const TEST_CARS: TestCar[] = [
  { label: "2023 Genesis G70",      bodyClass: "Sedan/Saloon",                                             color: "white" },
  { label: "2014 Toyota FJ Cruiser", bodyClass: "Sport Utility Vehicle [SUV]/Multipurpose Vehicle [MPV]", color: "blue" },
  { label: "2006 Porsche Cayman",    bodyClass: "Coupe",                                                   color: "silver" },
  { label: "2008 Ford Shelby GT500", bodyClass: "Coupe",                                                   color: "black" },
  { label: "2001 Honda S2000",       bodyClass: "Convertible/Cabriolet",                                   color: "silver" },
];

const DIAGONAL_STRIPES = (
  <div
    className="pointer-events-none absolute inset-x-[-20px] top-[64px] flex flex-col gap-1"
    style={{ transform: "skewY(-6deg)" }}
    aria-hidden="true"
  >
    <div className="h-[10px]" style={{ background: "var(--s1)" }} />
    <div className="h-[10px]" style={{ background: "var(--s2)" }} />
    <div className="h-[10px]" style={{ background: "var(--s3)" }} />
  </div>
);

function BayPanel({
  background,
  children,
  label,
}: { background: string; label: string; children: React.ReactNode }) {
  return (
    <div
      className="relative flex h-[170px] w-full items-center justify-center overflow-hidden"
      style={{ background }}
    >
      {DIAGONAL_STRIPES}
      <span
        className="absolute left-3 top-3 font-[family-name:var(--font-display)] text-[12px] font-bold tracking-[0.1em]"
        style={{ color: background === "#ffffff" ? "var(--ink)" : "#ffffff" }}
      >
        {label}
      </span>
      <div className="relative w-[280px]">{children}</div>
    </div>
  );
}

function LiverySwitcher() {
  const { livery, setLivery } = useLivery();
  return (
    <div className="flex flex-wrap gap-2 font-[family-name:var(--font-display)] text-[12px] font-semibold">
      {LIVERIES.map((l: Livery) => {
        const active = l === livery;
        return (
          <button
            key={l}
            type="button"
            onClick={() => setLivery(l)}
            className="px-3 py-1"
            style={{
              background: active ? "var(--ink)" : "#ffffff",
              color: active ? "#ffffff" : "var(--ink)",
              border: "1.5px solid var(--ink)",
              transform: "skewX(-12deg)",
            }}
          >
            <span className="inline-block" style={{ transform: "skewX(12deg)" }}>
              {LIVERY_LABELS[l].toUpperCase()}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default function SilhouettePreview() {
  return (
    <main className="mx-auto w-full max-w-[1280px] space-y-10 px-6 py-8 md:px-10">
      <header className="space-y-4">
        <h1 className="font-[family-name:var(--font-display)] text-[32px] font-bold italic uppercase leading-none">
          Silhouette Preview
        </h1>
        <p className="max-w-[640px] text-sm text-[color:var(--ink-soft)]">
          Dev page for commit 5b. Eight illustrated body-style silhouettes in three treatments.
          Switch livery to see the diagonal stripe colors behind each silhouette.
        </p>
        <LiverySwitcher />
      </header>

      {/* ---------- Mapping table ---------- */}
      <section className="space-y-3">
        <h2 className="font-[family-name:var(--font-display)] text-[20px] font-bold italic uppercase">
          NHTSA body-string &rarr; silhouette
        </h2>
        <div className="overflow-hidden border" style={{ borderColor: "var(--ink)", borderWidth: 1.5 }}>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr style={{ background: "var(--ink)", color: "#fff" }} className="text-left font-[family-name:var(--font-display)] text-[11px] uppercase tracking-[0.12em]">
                <th className="px-3 py-2">Test car</th>
                <th className="px-3 py-2">NHTSA BodyClass</th>
                <th className="px-3 py-2">Normalized key</th>
                <th className="px-3 py-2 w-[260px]">Silhouette (light-on-navy)</th>
              </tr>
            </thead>
            <tbody>
              {TEST_CARS.map((c) => {
                const key = normalizeBodyKey(c.bodyClass);
                return (
                  <tr key={c.label} className="border-t" style={{ borderColor: "var(--ink)" }}>
                    <td className="px-3 py-2 align-middle font-medium">{c.label}</td>
                    <td className="px-3 py-2 align-middle text-[color:var(--ink-soft)]">
                      <code className="font-mono text-[12px]">{c.bodyClass}</code>
                    </td>
                    <td className="px-3 py-2 align-middle font-[family-name:var(--font-display)] text-[13px] uppercase tracking-[0.08em]">
                      {key}
                    </td>
                    <td className="p-0 align-middle">
                      <div style={{ background: "var(--ink)" }} className="relative h-[90px] overflow-hidden">
                        <div
                          className="pointer-events-none absolute inset-x-[-20px] top-[36px] flex flex-col gap-[3px]"
                          style={{ transform: "skewY(-6deg)" }}
                          aria-hidden="true"
                        >
                          <div className="h-[6px]" style={{ background: "var(--s1)" }} />
                          <div className="h-[6px]" style={{ background: "var(--s2)" }} />
                          <div className="h-[6px]" style={{ background: "var(--s3)" }} />
                        </div>
                        <div className="relative flex h-full items-center justify-center">
                          <div className="w-[220px]">
                            <Silhouette body={c.bodyClass} color={c.color} variant="light" className="block w-full" />
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* ---------- Treatment grid ---------- */}
      <section className="space-y-3">
        <h2 className="font-[family-name:var(--font-display)] text-[20px] font-bold italic uppercase">
          All body types, three treatments
        </h2>
        <p className="text-sm text-[color:var(--ink-soft)]">
          Left: light-on-navy bay. Middle: dark-on-white bay. Right: listing-color tint on soft panel.
        </p>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
          {BODY_KEY_LIST.map((key: BodyKey) => (
            <div key={key} className="space-y-2 border bg-white p-3" style={{ borderColor: "var(--ink)", borderWidth: 1.5 }}>
              <div className="flex items-baseline justify-between">
                <span className="font-[family-name:var(--font-display)] text-[16px] font-bold italic uppercase">
                  {key}
                </span>
              </div>

              <BayPanel background="#0e1b33" label="BAY 01">
                <Silhouette body={key} variant="light" className="block w-full" />
              </BayPanel>

              <BayPanel background="#ffffff" label="BAY 02">
                <Silhouette body={key} variant="dark" className="block w-full" />
              </BayPanel>

              <div className="relative flex h-[170px] w-full items-center justify-center overflow-hidden bg-[color:var(--stat)]">
                <span className="absolute left-3 top-3 font-[family-name:var(--font-display)] text-[12px] font-bold tracking-[0.1em] text-[color:var(--ink-muted)]">
                  TINT
                </span>
                <div className="w-[280px]">
                  <Silhouette body={key} color="red" variant="tint" className="block w-full" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
