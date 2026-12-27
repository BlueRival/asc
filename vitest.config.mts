import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { z } from 'zod';

// The floor of coverage, from the file that holds the health metrics: npm run metrics reads the
// same number.
const { coverageFloor } = z
  .object({ coverageFloor: z.number().min(0).max(100) })
  .parse(
    JSON.parse(
      readFileSync(new URL('.github/metrics.json', import.meta.url), 'utf8'),
    ),
  );

export default defineConfig({
  test: {
    include: ['test/**/*.test.{js,ts,mts}'],
    environment: 'node',
    globals: true,
    bail: 1,
    // Some tests start real node and git processes, whose wall time depends on how busy the
    // machine is. The clock only ends a test that hangs; it never judges speed.
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'json-summary'],
      include: ['src/**'],
      // npm test fails when a kind is below the floor. Above it coverage may fall.
      thresholds: {
        lines: coverageFloor,
        branches: coverageFloor,
        functions: coverageFloor,
        statements: coverageFloor,
      },
    },
  },
});
