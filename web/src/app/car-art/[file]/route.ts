// Serve files from data/car-art/images/. Single path segment; names
// in the manifest are flat filenames, never nested paths. The segment
// is resolved under IMAGES_DIR and then checked against it to defeat
// traversal.

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { IMAGES_DIR } from "@/lib/images/manifest";

const ALLOWED_EXTS = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".svg"]);

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
};

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ file: string }> },
) {
  const { file } = await ctx.params;
  if (!file || file.includes("\0") || file.includes("/") || file.includes("\\") || file.includes("..")) {
    return new Response("not found", { status: 404 });
  }

  const resolved = path.resolve(IMAGES_DIR, file);
  const base = path.resolve(IMAGES_DIR);
  if (!resolved.startsWith(base + path.sep) && resolved !== base) {
    return new Response("not found", { status: 404 });
  }

  const ext = path.extname(resolved).toLowerCase();
  if (!ALLOWED_EXTS.has(ext)) return new Response("not found", { status: 404 });

  try {
    const s = await stat(resolved);
    if (!s.isFile()) return new Response("not found", { status: 404 });
  } catch {
    return new Response("not found", { status: 404 });
  }

  const body = await readFile(resolved);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": MIME[ext] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
