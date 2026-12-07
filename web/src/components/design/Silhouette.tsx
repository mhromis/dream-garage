// Inline-SVG silhouette with three livery-style treatments:
//   - "light": white body/hubs navy, for navy bay panels
//   - "dark":  navy body, white hubs, for white bay panels
//   - "tint":  listing-color body on a soft gray panel
// The parent element handles the surrounding panel, cut corner, and
// diagonal livery stripes behind the silhouette.

import { colorFor, normalizeBodyKey, svgSilhouetteMarkup, type BodyKey } from "@/lib/images/silhouette";

export type SilhouetteVariant = "light" | "dark" | "tint";

export interface SilhouetteProps {
  body: string | null | undefined;
  color?: string | null;
  variant: SilhouetteVariant;
  className?: string;
}

function fillsFor(variant: SilhouetteVariant, color: string | null | undefined): { body: string; hub: string; bg: string | null } {
  if (variant === "light") return { body: "#ffffff", hub: "#0e1b33", bg: null };
  if (variant === "dark") return { body: "#0e1b33", hub: "#ffffff", bg: null };
  return { body: colorFor(color), hub: "#374151", bg: "#f3f4f6" };
}

export function Silhouette({ body, color, variant, className }: SilhouetteProps) {
  const key: BodyKey = normalizeBodyKey(body);
  const { body: bodyFill, hub, bg } = fillsFor(variant, color);
  const markup = svgSilhouetteMarkup(key, bodyFill, hub, bg);
  const classes = [
    "[&>svg]:block [&>svg]:w-full [&>svg]:h-auto",
    className ?? "",
  ].filter(Boolean).join(" ");
  return (
    <span
      className={classes}
      // Inline-SVG fragment generated in-process from a fixed template.
      // No user input touches the SVG string.
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
