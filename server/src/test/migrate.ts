import { execSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';

/** Applies every migration to the test database once, before any test file runs. */
export default ({ config }: TestProject): void => {
  execSync('npx prisma migrate deploy', {
    stdio: 'pipe',
    env: { ...process.env, DATABASE_URL: config.env.DATABASE_URL },
  });
};
