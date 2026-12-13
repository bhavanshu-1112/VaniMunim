import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvFile } from 'node:process';
import { spawnSync, spawn } from 'node:child_process';

function loadRootEnvIfPresent() {
  const rootEnv = resolve('.env');
  if (existsSync(rootEnv)) {
    loadEnvFile(rootEnv);
  }
}

function isRemoteDatabaseUrl(url) {
  return Boolean(url) && !/localhost|127\.0\.0\.1/i.test(url);
}

function resolveDevEnv() {
  loadRootEnvIfPresent();
  const dbUrl = process.env.DATABASE_URL;
  const forcePglite = process.env.USE_PGLITE === 'true';

  if (!forcePglite && isRemoteDatabaseUrl(dbUrl)) {
    console.log('[dev] Using remote DATABASE_URL (USE_PGLITE=false)');
    return {
      ...process.env,
      USE_PGLITE: 'false',
      STORAGE_PROFILE: process.env.STORAGE_PROFILE ?? 'postgres',
    };
  }

  const hasDocker = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
  if (hasDocker) {
    console.log('[dev] Starting Postgres and Redis via docker compose...');
    spawnSync('docker', ['compose', 'up', '-d', 'db', 'redis'], { stdio: 'inherit' });
    return { ...process.env };
  }

  if (!forcePglite && process.env.USE_PGLITE === 'false' && dbUrl) {
    console.log('[dev] Using configured local DATABASE_URL (USE_PGLITE=false)');
    return { ...process.env, STORAGE_PROFILE: process.env.STORAGE_PROFILE ?? 'postgres' };
  }

  console.log(
    '[dev] Docker unavailable; starting with USE_PGLITE=true and STORAGE_PROFILE=postgres',
  );
  return {
    ...process.env,
    USE_PGLITE: 'true',
    PGLITE_DATA_DIR: '.pglite-data',
    STORAGE_PROFILE: 'postgres',
  };
}

const env = resolveDevEnv();
const childStdio = [process.stdin.isTTY ? 'inherit' : 'ignore', 'inherit', 'inherit'];

const server = spawn('npm', ['run', 'dev', '-w', 'apps/server'], {
  stdio: childStdio,
  shell: process.platform === 'win32',
  env,
});

const web = spawn('npm', ['run', 'dev', '-w', 'apps/web'], {
  stdio: childStdio,
  shell: process.platform === 'win32',
  env,
});

function shutdown() {
  server.kill();
  web.kill();
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
