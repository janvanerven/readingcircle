import path from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Test against the shared sources, so no build is needed first
    alias: { '@readingcircle/shared': path.resolve(import.meta.dirname, '../shared/src/index.ts') },
  },
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/env.ts'],
    // bcrypt and the Open Library throttle make some tests take a few seconds
    // Hide the app's console output (e.g. emails logged instead of sent) unless a test fails
    silent: 'passed-only',
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
