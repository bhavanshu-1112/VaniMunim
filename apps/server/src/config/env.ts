import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';

/**
 * Load the workspace root `.env` file when present, without overwriting
 * environment variables already provided by the caller or test runner.
 */
export function loadRootEnv(): void {
  if (process.env.NODE_ENV === 'test' || process.env.JEST_WORKER_ID !== undefined) {
    return;
  }
  for (const candidate of [resolve('.env'), resolve('../../.env')]) {
    if (existsSync(candidate)) {
      loadEnvFile(candidate);
      return;
    }
  }
}
