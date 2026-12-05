import { Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';
import type { Database } from './types.js';
import { PgliteDialect } from './pgliteDialect.js';

export interface DbConnectionOptions {
  databaseUrl?: string;
  usePglite?: boolean;
  pgliteDataDir?: string;
}

export interface DbConnection {
  db: Kysely<Database>;
  isPglite: boolean;
  rawExec(statement: string): Promise<void>;
  rawQuery<T>(statement: string, params?: unknown[]): Promise<T[]>;
  close(): Promise<void>;
}

async function canConnectPg(databaseUrl: string, strict: boolean): Promise<Pool | null> {
  const pool = new Pool({ connectionString: databaseUrl, max: 10, connectionTimeoutMillis: 8000 });
  try {
    await pool.query('SELECT 1');
    return pool;
  } catch (err) {
    await pool.end().catch(() => {});
    if (strict) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new Error(`PostgreSQL connection failed with USE_PGLITE=false/production: ${msg}`);
    }
    return null;
  }
}

export async function createDbConnection(opts: DbConnectionOptions = {}): Promise<DbConnection> {
  const databaseUrl = opts.databaseUrl ?? process.env.DATABASE_URL;
  const forcePglite = opts.usePglite ?? process.env.USE_PGLITE === 'true';
  const strictPg = process.env.USE_PGLITE === 'false' || process.env.NODE_ENV === 'production';

  if (!forcePglite && databaseUrl) {
    const pool = await canConnectPg(databaseUrl, strictPg);
    if (pool) {
      const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
      return {
        db,
        isPglite: false,
        async rawExec(statement: string) {
          await pool.query(statement);
        },
        async rawQuery<T>(statement: string, params: unknown[] = []) {
          const res = await pool.query(statement, params);
          return res.rows as T[];
        },
        async close() {
          await db.destroy();
        },
      };
    }
  }

  const pglite = new PGlite({
    dataDir: opts.pgliteDataDir,
    extensions: { pg_trgm },
  });
  const db = new Kysely<Database>({ dialect: new PgliteDialect(pglite) });
  return {
    db,
    isPglite: true,
    async rawExec(statement: string) {
      await pglite.exec(statement);
    },
    async rawQuery<T>(statement: string, params: unknown[] = []) {
      const res = await pglite.query<T>(statement, params);
      return res.rows;
    },
    async close() {
      await db.destroy();
    },
  };
}

export function toInt(value: string | number): number {
  return typeof value === 'number' ? value : Number.parseInt(value, 10);
}

export async function explainQuery(
  conn: DbConnection,
  querySql: string,
  params: unknown[] = [],
): Promise<string[]> {
  const rows = await conn.rawQuery<{ 'QUERY PLAN': string }>(`EXPLAIN ${querySql}`, params);
  return rows.map((r) => r['QUERY PLAN']);
}

export { sql };
