import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    globalSetup: './tests/globalSetup.js',
    hookTimeout: 30_000,
  },
});
