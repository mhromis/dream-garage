// resolveRepoRoot walks up for a CLAUDE.md marker. Uses a real tmp
// directory tree so the behavior matches what runs in production.

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resolveRepoRoot } from "../paths";

let ROOT = "";
let NESTED = "";

beforeAll(() => {
  ROOT = mkdtempSync(path.join(tmpdir(), "dg-paths-"));
  writeFileSync(path.join(ROOT, "CLAUDE.md"), "marker");
  NESTED = path.join(ROOT, "web", "src", "lib", "http");
  mkdirSync(NESTED, { recursive: true });
});
afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

describe("resolveRepoRoot", () => {
  it("finds the repo root by walking up from a nested directory", () => {
    expect(resolveRepoRoot(NESTED)).toBe(ROOT);
  });

  it("returns the marker directory itself when called on it", () => {
    expect(resolveRepoRoot(ROOT)).toBe(ROOT);
  });

  it("falls back to startDir/.. when no marker is found anywhere", () => {
    const orphan = mkdtempSync(path.join(tmpdir(), "dg-orphan-"));
    try {
      const sub = path.join(orphan, "web");
      mkdirSync(sub);
      // No CLAUDE.md anywhere up the chain -> falls back to parent.
      expect(resolveRepoRoot(sub)).toBe(orphan);
    } finally {
      rmSync(orphan, { recursive: true, force: true });
    }
  });

  it("the exported REPO_ROOT resolves to this repo (contains CLAUDE.md)", async () => {
    const { REPO_ROOT } = await import("../paths");
    const { existsSync } = await import("node:fs");
    expect(existsSync(path.join(REPO_ROOT, "CLAUDE.md"))).toBe(true);
  });
});
