// Anchor curves (game-design 3.1) and log-rarity (3.2). Pure
// functions: no I/O, no randomness, same inputs -> same outputs.

export type Anchor = readonly [raw: number, score: number];

// Linear interpolation between the two nearest anchors. Clamps at both
// ends to the anchor scores at the endpoints. Anchors MUST be sorted
// by raw value ascending; the caller is responsible for that.
// Linear interpolation between the two nearest anchors by raw value.
// Accepts anchors in either monotonic direction (ascending or
// descending in raw); scores at the endpoints become the clamp values.
// So a "lower raw is better" curve like power-to-weight
// [(20,0), (14,45), ..., (4,100)] can be given as-is.
export function interpolate(anchors: readonly Anchor[], x: number): number {
  if (anchors.length === 0) return 0;
  if (!Number.isFinite(x)) return 0;
  const sorted = anchors.slice().sort((a, b) => a[0] - b[0]);
  if (x <= sorted[0][0]) return sorted[0][1];
  const last = sorted[sorted.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 1; i < sorted.length; i++) {
    const [x1, y1] = sorted[i - 1];
    const [x2, y2] = sorted[i];
    if (x <= x2) {
      const t = (x - x1) / (x2 - x1);
      return y1 + t * (y2 - y1);
    }
  }
  return last[1];
}

export function flip(score: number): number {
  return 100 - score;
}

// log_rarity: rare (low n) -> high score. At n = N_min score 100, at
// n = N_max score 0. Clamped to 0..100 outside the range.
export function logRarity(n: number, bounds: { N_min: number; N_max: number }): number {
  if (!Number.isFinite(n) || n <= 0) return 0;
  const { N_min, N_max } = bounds;
  if (!(N_max > N_min) || N_min <= 0) return 0;
  const num = Math.log10(N_max) - Math.log10(n);
  const den = Math.log10(N_max) - Math.log10(N_min);
  const raw = 100 * (num / den);
  if (raw <= 0) return 0;
  if (raw >= 100) return 100;
  return raw;
}
