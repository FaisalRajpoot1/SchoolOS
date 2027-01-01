import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:postgres@127.0.0.1:55432/schoolos_test?schema=public';

// These tests write freely, so refuse any database that isn't clearly a test one.
if (!new URL(DATABASE_URL).pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL must point to a database whose name ends with "_test"');
}

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.int.test.ts'],
    globalSetup: ['src/test/migrate.ts'],
    testTimeout: 20_000,
    env: {
      DATABASE_URL,
      NODE_ENV: 'test',
      LOG_LEVEL: 'fatal',
      RETURN_RESET_TOKEN: 'true',
      JWT_ACCESS_SECRET: 'integration-test-access',
      JWT_REFRESH_SECRET: 'integration-test-refresh',
    },
  },
});
