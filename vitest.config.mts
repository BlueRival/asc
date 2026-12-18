import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.{js,ts,mts}'],
    // test/zod is run by "npm run test:zod", once for each zod version.
    exclude: [...configDefaults.exclude, 'test/zod/**'],
    environment: 'node',
    globals: true,
    bail: 1,
    // Some tests start real node and git processes, whose wall time depends on how busy the
    // machine is. The clock only ends a test that hangs; it never judges speed.
    testTimeout: 60_000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**'],
      // Every line and branch of src is run by a test. Keep it so.
      thresholds: {
        lines: 100,
        branches: 100,
        functions: 100,
        statements: 100,
      },
    },
  },
});
