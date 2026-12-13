import { pathToFileURL } from 'node:url';
import { loadRootEnv } from './config/env.js';
import { createDbConnection } from './infrastructure/db/connection.js';
import { seedDatabase } from './infrastructure/db/seed.js';
import { logger } from './infrastructure/logging/logger.js';
import { buildServerApp } from './interface/app.js';

export { buildServerApp } from './interface/app.js';

async function main(): Promise<void> {
  const conn = await createDbConnection({
    pgliteDataDir: process.env.PGLITE_DATA_DIR || undefined,
  });
  if (process.env.NODE_ENV !== 'production' || process.env.SEED_DEMO_DATA === 'true') {
    await seedDatabase(conn);
  }
  const { app } = await buildServerApp({ conn });
  const port = Number(process.env.PORT ?? 3001);
  const host = process.env.HOST ?? '127.0.0.1';

  await app.listen({ port, host });
  logger.info({ port, host, isPglite: conn.isPglite }, 'VaniMunim server listening');

  const shutdown = async () => {
    await app.close();
    await conn.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  loadRootEnv();
  await main();
}
