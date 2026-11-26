import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Los paquetes del workspace se resuelven a `src/` (export condition "development").
    conditions: ['development'],
  },
  test: {
    include: ['packages/*/test/**/*.test.ts'],
    environment: 'node',
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['packages/*/src/**/*.ts'],
      exclude: ['packages/*/src/main/**', 'packages/*/src/**/index.ts'],
    },
  },
});
