import { defineConfig } from 'vitest/config';
import { configTestes } from './vitest.config.js';

export default defineConfig({
  ...configTestes,
  test: {
    ...configTestes.test,
    include: ['**/*.e2e-spec.ts'],
  },
});
