import { randomUUID } from 'node:crypto';
import type {
  CatalogCache,
  IdempotencyStore,
  LockManager,
} from '../../application/ports/storagePorts.js';

export interface RedisLikeClient {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, pxArg: 'PX', ttlMs: number, nx?: 'NX'): Promise<string | null>;
  del(...keys: string[]): Promise<number>;
  keys(pattern: string): Promise<string[]>;
  eval(script: string, numKeys: number, ...args: Array<string | number>): Promise<unknown>;
}

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`;

export class RedisIdempotencyStore implements IdempotencyStore {
  constructor(private readonly client: RedisLikeClient) {}

  async get<T>(merchantId: string, key: string): Promise<T | null> {
    const raw = await this.client.get(`idem:${merchantId}:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async setIfAbsent<T>(
    merchantId: string,
    key: string,
    operation: string,
    value: T,
    ttlMs: number,
  ): Promise<boolean> {
    const res = await this.client.set(
      `idem:${merchantId}:${key}`,
      JSON.stringify({ ...(value as Record<string, unknown>), operation }),
      'PX',
      ttlMs,
      'NX',
    );
    return res === 'OK';
  }
}

export class RedisLockManager implements LockManager {
  constructor(private readonly client: RedisLikeClient) {}

  async withLock<T>(resourceKey: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
    const lockKey = `lock:${resourceKey}`;
    const token = randomUUID();
    const deadline = Date.now() + Math.max(2000, ttlMs);

    while (Date.now() < deadline) {
      const ok = await this.client.set(lockKey, token, 'PX', ttlMs, 'NX');
      if (ok === 'OK') {
        try {
          return await fn();
        } finally {
          await this.client.eval(RELEASE_LOCK_LUA, 1, lockKey, token);
        }
      }
      await new Promise((r) => setTimeout(r, 15));
    }
    throw new Error(`Unable to acquire Redis lock for ${resourceKey}`);
  }
}

export class RedisCatalogCache implements CatalogCache {
  constructor(private readonly client: RedisLikeClient) {}

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.client.get(`cat:${key}`);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  async set<T>(key: string, value: T, ttlMs: number): Promise<void> {
    await this.client.set(`cat:${key}`, JSON.stringify(value), 'PX', ttlMs);
  }

  async invalidatePrefix(prefix: string): Promise<void> {
    const matched = await this.client.keys(`cat:${prefix}*`);
    if (matched.length > 0) {
      await this.client.del(...matched);
    }
  }
}
