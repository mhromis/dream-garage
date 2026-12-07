import { describe, expect, it } from "vitest";
import { interpolate, flip, logRarity } from "../curves";

const P2W = [[20, 0], [14, 45], [10, 70], [8, 83], [6, 95], [4, 100]] as const;

describe("interpolate", () => {
  it("returns anchor scores at exact anchor points", () => {
    for (const [x, y] of P2W) expect(interpolate(P2W, x)).toBe(y);
  });
  it("linear between neighbors", () => {
    // Midpoint of (14,45) and (10,70) at x=12 -> 57.5
    expect(interpolate(P2W, 12)).toBeCloseTo(57.5, 6);
    // Midpoint of (6,95) and (4,100) at x=5 -> 97.5
    expect(interpolate(P2W, 5)).toBeCloseTo(97.5, 6);
  });
  it("clamps below the lowest anchor to that anchor's score (p2w: x=25 -> 0)", () => {
    expect(interpolate(P2W, 25)).toBe(0);
    expect(interpolate(P2W, 1000)).toBe(0);
  });
  it("clamps above the highest anchor to that anchor's score (p2w: x=0 -> 100)", () => {
    expect(interpolate(P2W, 0)).toBe(100);
    expect(interpolate(P2W, -1)).toBe(100);
  });
});

describe("flip", () => {
  it("flip(40)=60, flip(0)=100, flip(100)=0", () => {
    expect(flip(40)).toBe(60);
    expect(flip(0)).toBe(100);
    expect(flip(100)).toBe(0);
  });
});

describe("logRarity", () => {
  const B = { N_min: 30, N_max: 32119 };
  it("n=N_min -> 100, n=N_max -> 0", () => {
    expect(logRarity(30, B)).toBeCloseTo(100, 6);
    expect(logRarity(32119, B)).toBeCloseTo(0, 6);
  });
  it("Viper-level count scores higher than F-150-level count (direction normal)", () => {
    expect(logRarity(30, B)).toBeGreaterThan(logRarity(32000, B));
  });
  it("mid-log point: n = sqrt(N_min * N_max) -> 50", () => {
    const mid = Math.sqrt(B.N_min * B.N_max);
    expect(logRarity(mid, B)).toBeCloseTo(50, 6);
  });
  it("clamps: n below N_min -> 100, n above N_max -> 0, n<=0 -> 0", () => {
    expect(logRarity(1, B)).toBe(100);
    expect(logRarity(100000, B)).toBe(0);
    expect(logRarity(0, B)).toBe(0);
    expect(logRarity(-5, B)).toBe(0);
  });
});
