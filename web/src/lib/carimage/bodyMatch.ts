// carimage has no body-style parameter: resolve and render take only
// make/model/year slugs, so a wagon whose model is mostly sold as a sedan
// (2003 Passat W8 4Motion wagon) renders as the sedan. When the car is a
// wagon and the resolved model slug isn't a wagon model, skip the render
// and let the card show the wagon silhouette instead. Checked between
// resolve and render, so a mismatch costs no render call.

import { normalizeBodyKey } from "../images/silhouette";

// Model slugs that are wagon models in their own right.
const WAGON_SLUG = /wagon|variant|avant|allroad|estate|touring|alltrack|shooting-?brake|cross-?country|^v\d{2}/i;

export function wagonRenderMismatch(bodyStyle: string | null | undefined, modelSlug: string): boolean {
  if (!bodyStyle || normalizeBodyKey(bodyStyle) !== "wagon") return false;
  return !WAGON_SLUG.test(modelSlug);
}
