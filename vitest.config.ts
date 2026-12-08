import { defineConfig } from 'vitest/config';

export default defineConfig({
  // parties simulées de plusieurs minutes : 5 s par défaut ne suffisent pas quand les fichiers tournent en parallèle
  test: { include: ['shared/test/**/*.test.ts', 'server/test/**/*.test.ts'], testTimeout: 30000 },
});
