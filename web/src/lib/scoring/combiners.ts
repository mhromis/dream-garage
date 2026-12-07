// Car-score combiners (game-design 4, D49). Pure.

export interface ScoredPair { score: number; weight: number }

function sumWeights(pairs: readonly ScoredPair[]): number {
  let s = 0;
  for (const p of pairs) s += p.weight;
  return s;
}

// Weighted sum: sum(w_i * s_i) / sum(w_i).
export function weightedSum(pairs: readonly ScoredPair[]): number {
  if (pairs.length === 0) return 0;
  const W = sumWeights(pairs);
  if (W <= 0) return 0;
  let acc = 0;
  for (const p of pairs) acc += p.weight * p.score;
  return acc / W;
}

// Weighted geometric mean, with a floor of 1 inside the log so a
// single zero doesn't make the whole car 0.
export function weightedGeometric(pairs: readonly ScoredPair[]): number {
  if (pairs.length === 0) return 0;
  const W = sumWeights(pairs);
  if (W <= 0) return 0;
  let acc = 0;
  for (const p of pairs) acc += p.weight * Math.log(Math.max(p.score, 1));
  return Math.exp(acc / W);
}

export type CombinerKind = "sum" | "geometric";
export function combine(kind: CombinerKind, pairs: readonly ScoredPair[]): number {
  return kind === "geometric" ? weightedGeometric(pairs) : weightedSum(pairs);
}
