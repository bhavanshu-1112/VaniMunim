import { spawnSync, spawn } from 'node:child_process';

const hasDocker = spawnSync('docker', ['info'], { stdio: 'ignore' }).status === 0;
if (hasDocker) {
  console.log('[dev] Starting Postgres and Redis via docker compose...');
  spawnSync('docker', ['compose', 'up', '-d', 'db', 'redis'], { stdio: 'inherit' });
} else {
  console.log(
    '[dev] Docker unavailable; starting with USE_PGLITE=true and STORAGE_PROFILE=postgres',
  );
}

const env = {
  ...process.env,
  ...(hasDocker
    ? {}
    : { USE_PGLITE: 'true', PGLITE_DATA_DIR: '.pglite-data', STORAGE_PROFILE: 'postgres' }),
};

const server = spawn('npm', ['run', 'dev', '-w', 'apps/server'], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env,
});

const web = spawn('npm', ['run', 'dev', '-w', 'apps/web'], {
  stdio: 'inherit',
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
