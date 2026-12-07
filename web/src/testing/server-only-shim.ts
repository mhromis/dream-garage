// Vitest shim: the real "server-only" package throws when imported in a
// non-Next.js context, which is exactly what we want in production and
// exactly what we don't want in tests. This shim is wired up in
// vitest.config.mts.

export {};
