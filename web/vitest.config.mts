// Vitest config. Tests here parse strings, JSON, and HTML fixtures
// (intake parsers, budget math, scoring later), so the Node environment is
// sufficient. Switch to jsdom only if a test needs a real DOM.

import path from "node:path";
import { defineConfig } from "vitest/config";

const here = import.meta.dirname;

export default defineConfig({
  resolve: {
    alias: {
      // "server-only" throws on plain Node to protect server bundles from
      // leaking into the client. In tests we want to import the server
      // modules directly, so alias it to an empty shim.
      "server-only": path.resolve(here, "src/testing/server-only-shim.ts"),
      "@": path.resolve(here, "src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
