// Resolve the repo root explicitly. Walks up from a starting directory
// looking for a marker that only lives at the repo root (CLAUDE.md,
// falling back to .git). process.cwd() alone isn't reliable because
// the server may be launched from a parent folder; the file-based
// location isn't reliable either because Next may bundle server code
// into .next and shift import.meta.url. Walking for a known marker
// is independent of either.

import { existsSync } from "node:fs";
import path from "node:path";

export const REPO_MARKERS = ["CLAUDE.md", ".git"];
const MAX_UP = 10;

export function resolveRepoRoot(startDir: string): string {
  let dir = path.resolve(startDir);
  for (let i = 0; i < MAX_UP; i++) {
    for (const marker of REPO_MARKERS) {
      if (existsSync(path.join(dir, marker))) return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  // Fallback: parent of the start directory (assuming start is web/).
  return path.resolve(startDir, "..");
}

export const REPO_ROOT = resolveRepoRoot(process.cwd());
