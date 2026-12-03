import { defineConfig } from 'vitest/config';
import dotenv from 'dotenv';

dotenv.config({
  path: '.env.test',
  override: false,
});

const testUrl = process.env.TEST_DATABASE_URL;

if (!testUrl || new URL(testUrl).pathname !== '/transcendence_test') {
  throw new Error('TEST_DATABASE_URL must target transcendence_test');
}

process.env.DATABASE_URL = testUrl;

export default defineConfig({
  test: {
    globals: true,
    root: './',
    include: ['**/*.spec.ts', '**/*.e2e-spec.ts'],
  },
});