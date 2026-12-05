import { sql } from 'kysely';
import type {
  CatalogCache,
  IdempotencyStore,
  LockManager,
} from '../../application/ports/storagePorts.js';
import type { DbConnection } from '../db/connection.js';

function fnv1a32Signed(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash | 0;
}

export class PostgresIdempotencyStore implements IdempotencyStore {
  constructor(private readonly conn: DbConnection) {}

  async get<T>(merchantId: string, key: string): Promise<T | null> {
    const row = await this.conn.db
      .selectFrom('idempotency_keys')
      .select(['result_json', 'expires_at'])
      .where('merchant_id', '=', merchantId)
      .where('idempotency_key', '=', key)
      .executeTakeFirst();
    if (!row) return null;
    if (new Date(row.expires_at).getTime() <= Date.now()) return null;
    return row.result_json as unknown as T;
  }

  async setIfAbsent<T>(
    merchantId: string,
    key: string,
    operation: string,
    value: T,
    ttlMs: number,
  ): Promise<boolean> {
    const expiresAt = new Date(Date.now() + ttlMs);
    await this.conn.db
      .deleteFrom('idempotency_keys')
      .where('merchant_id', '=', merchantId)
      .where('idempotency_key', '=', key)
      .where('expires_at', '<=', new Date())
      .execute();

    const inserted = await this.conn.db
      .insertInto('idempotency_keys')
      .values({
        merchant_id: merchantId,
        idempotency_key: key,
        operation,
        result_json: JSON.stringify(value),
        expires_at: expiresAt,
      })
      .onConflict((oc) => oc.columns(['merchant_id', 'idempotency_key']).doNothing())
      .returning(['idempotency_key'])
      .executeTakeFirst();
    return Boolean(inserted);
  }
}

export class PostgresAdvisoryLockManager implements LockManager {
  constructor(private readonly conn: DbConnection) {}

  async withLock<T>(resourceKey: string, _ttlMs: number, fn: () => Promise<T>): Promise<T> {
    const lockId = fnv1a32Signed(resourceKey);
    return this.conn.db.transaction().execute(async (trx) => {
      await sql`SELECT pg_advisory_xact_lock(${lockId})`.execute(trx);
      return fn();
    });
  }
}

interface CacheEntry {
  value: unknown;
  expiresAtMs: number;
}

export class InMemoryCatalogCache implements CatalogCache {
  private readonly store = new Map<string, CacheEntry>();

  async get<T>(key: string): Promise<T | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs <= Date.now()) {
      this.store.delete(key);
      return null;
    }
    return entry.value as T;
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    this.store.set(key, { value, expiresAtMs: Date.now() + ttlMs });
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    for (const k of this.store.keys()) {
      if (k.startsWith(prefix)) this.store.delete(k);
    }
  }
}
