import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DbConnection } from './connection.js';

function resolveMigrationsDir(): string {
  const candidates = [resolve('db/migrations'), resolve('../../db/migrations')];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  throw new Error('Could not locate db/migrations directory');
}

export async function runMigrations(conn: DbConnection): Promise<string[]> {
  const dir = resolveMigrationsDir();
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const applied: string[] = [];
  for (const file of files) {
    const existing = await conn
      .rawQuery<{ version: string }>('SELECT version FROM schema_migrations WHERE version = $1', [
        file,
      ])
      .catch(() => []);
    if (existing.length > 0) continue;

    const sqlText = readFileSync(join(dir, file), 'utf8');
    await conn.rawExec(sqlText);
    await conn.db
      .insertInto('schema_migrations')
      .values({ version: file })
      .onConflict((oc) => oc.column('version').doNothing())
      .execute();
    applied.push(file);
  }
  return applied;
}
