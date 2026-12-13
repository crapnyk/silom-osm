import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Many tests make full design runs (~1-3 s each, longer when test files run in parallel). They check results,
    // not speed (speed is profiled separately), so a slow machine or a busy run must not fail them.
    testTimeout: 20_000,
  },
});
