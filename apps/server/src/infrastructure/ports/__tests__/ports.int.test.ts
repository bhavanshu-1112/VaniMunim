import type {
  CatalogCache,
  IdempotencyStore,
  LockManager,
} from '../../../application/ports/storagePorts.js';
import { createDbConnection, type DbConnection } from '../../db/connection.js';
import { seedDatabase } from '../../db/seed.js';
import { SEED_MERCHANT } from '../../db/seedCustomers.js';
import {
  InMemoryCatalogCache,
  PostgresAdvisoryLockManager,
  PostgresIdempotencyStore,
} from '../postgresPorts.js';
import {
  RedisCatalogCache,
  RedisIdempotencyStore,
  RedisLockManager,
  type RedisLikeClient,
} from '../redisPorts.js';

function createInMemoryRedisStub(): RedisLikeClient {
  const data = new Map<string, { val: string; exp: number }>();
  const purgeIfExpired = (k: string): void => {
    const e = data.get(k);
    if (e && e.exp <= Date.now()) data.delete(k);
  };
  return {
    async get(k) {
      purgeIfExpired(k);
      return data.get(k)?.val ?? null;
    },
    async set(k, v, _px, ttlMs, nx) {
      purgeIfExpired(k);
      if (nx === 'NX' && data.has(k)) return null;
      data.set(k, { val: v, exp: Date.now() + ttlMs });
      return 'OK';
    },
    async del(...keys) {
      let count = 0;
      for (const k of keys) {
        if (data.delete(k)) count += 1;
      }
      return count;
    },
    async keys(pattern) {
      const prefix = pattern.replace(/\*$/, '');
      return [...data.keys()].filter((k) => k.startsWith(prefix));
    },
    async eval(_script, _numKeys, k, token) {
      if (data.get(String(k))?.val === String(token)) {
        data.delete(String(k));
        return 1;
      }
      return 0;
    },
  };
}

async function runPortContracts(
  idempotency: IdempotencyStore,
  locks: LockManager,
  cache: CatalogCache,
): Promise<void> {
  const key = `k-${Date.now()}`;
  expect(await idempotency.get(SEED_MERCHANT.id, key)).toBeNull();
  expect(
    await idempotency.setIfAbsent(SEED_MERCHANT.id, key, 'credit_sale', { ok: true }, 60_000),
  ).toBe(true);
  expect(
    await idempotency.setIfAbsent(SEED_MERCHANT.id, key, 'credit_sale', { ok: false }, 60_000),
  ).toBe(false);
  expect(await idempotency.get<{ ok: boolean }>(SEED_MERCHANT.id, key)).toMatchObject({ ok: true });

  let counter = 0;
  await Promise.all([
    locks.withLock('stock:item-rice', 2000, async () => {
      const before = counter;
      await new Promise((r) => setTimeout(r, 15));
      counter = before + 1;
    }),
    locks.withLock('stock:item-rice', 2000, async () => {
      const before = counter;
      await new Promise((r) => setTimeout(r, 15));
      counter = before + 1;
    }),
  ]);
  expect(counter).toBe(2);

  await cache.set('m1:items', [{ id: 'i1' }], 60_000);
  await cache.set('m1:customers', [{ id: 'c1' }], 60_000);
  expect(await cache.get('m1:items')).toEqual([{ id: 'i1' }]);
  await cache.invalidatePrefix('m1:');
  expect(await cache.get('m1:items')).toBeNull();
  expect(await cache.get('m1:customers')).toBeNull();
}

describe('Storage ports shared contract tests', () => {
  let conn: DbConnection;

  beforeAll(async () => {
    conn = await createDbConnection({ usePglite: true });
    await seedDatabase(conn);
  }, 20_000);

  afterAll(async () => {
    await conn.close();
  });

  it('satisfies idempotency, lock, and cache contracts on Postgres profile adapters', async () => {
    await runPortContracts(
      new PostgresIdempotencyStore(conn),
      new PostgresAdvisoryLockManager(conn),
      new InMemoryCatalogCache(),
    );
  });

  it('satisfies idempotency, lock, and cache contracts on Redis adapters', async () => {
    const stub = createInMemoryRedisStub();
    await runPortContracts(
      new RedisIdempotencyStore(stub),
      new RedisLockManager(stub),
      new RedisCatalogCache(stub),
    );
  });
});
