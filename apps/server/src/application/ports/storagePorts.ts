export interface IdempotencyStore {
  get<T>(merchantId: string, key: string): Promise<T | null>;
  setIfAbsent<T>(
    merchantId: string,
    key: string,
    operation: string,
    value: T,
    ttlMs: number,
  ): Promise<boolean>;
}

export interface LockManager {
  withLock<T>(resourceKey: string, ttlMs: number, fn: () => Promise<T>): Promise<T>;
}

export interface CatalogCache {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlMs: number): Promise<void>;
  invalidatePrefix(prefix: string): Promise<void>;
}
