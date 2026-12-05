import type { Transaction } from 'kysely';
import type { Database } from '../types.js';

export interface CommitResult {
  workflowId: string;
  state: 'COMMITTED' | 'REVERSED';
  totalPaise: number;
  newBalancePaise?: number;
  idempotentReplay: boolean;
}

export async function checkIdempotency(
  trx: Transaction<Database>,
  merchantId: string,
  idempotencyKey: string,
): Promise<CommitResult | null> {
  const existing = await trx
    .selectFrom('idempotency_keys')
    .select(['result_json'])
    .where('merchant_id', '=', merchantId)
    .where('idempotency_key', '=', idempotencyKey)
    .executeTakeFirst();
  if (!existing) return null;
  const parsed =
    typeof existing.result_json === 'string'
      ? (JSON.parse(existing.result_json) as CommitResult)
      : (existing.result_json as unknown as CommitResult);
  return { ...parsed, idempotentReplay: true };
}

export async function saveIdempotency(
  trx: Transaction<Database>,
  merchantId: string,
  idempotencyKey: string,
  operation: string,
  result: CommitResult,
): Promise<void> {
  await trx
    .insertInto('idempotency_keys')
    .values({
      merchant_id: merchantId,
      idempotency_key: idempotencyKey,
      operation,
      result_json: JSON.stringify(result),
      expires_at: new Date(Date.now() + 24 * 60 * 60_000),
    })
    .onConflict((oc) => oc.columns(['merchant_id', 'idempotency_key']).doNothing())
    .execute();
}
