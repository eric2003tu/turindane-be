import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // A remote database can take seconds to open its first connections.
    hookTimeout: 90_000,
    testTimeout: 30_000,
  },
});
