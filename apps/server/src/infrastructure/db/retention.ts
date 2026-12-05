import type { DbConnection } from './connection.js';

export async function purgeExpiredRetentionData(
  conn: DbConnection,
  retentionDays = Number(process.env.DATA_RETENTION_DAYS ?? 30),
): Promise<{ deletedIdempotencyKeys: number; redactedWorkflows: number }> {
  const safeDays = Math.max(1, Math.floor(retentionDays));
  const cutoff = new Date(Date.now() - safeDays * 86_400_000);

  const deletedKeys = await conn.db
    .deleteFrom('idempotency_keys')
    .where('expires_at', '<', new Date())
    .executeTakeFirst();

  const redacted = await conn.db
    .updateTable('workflows')
    .set({
      readback_text: '[REDACTED_BY_RETENTION]',
      proposal_json: JSON.stringify({ redacted: true }),
    })
    .where('created_at', '<', cutoff)
    .where('state', 'in', ['COMMITTED', 'CANCELLED', 'REJECTED', 'EXPIRED', 'REVERSED'])
    .executeTakeFirst();

  return {
    deletedIdempotencyKeys: Number(deletedKeys.numDeletedRows ?? 0),
    redactedWorkflows: Number(redacted.numUpdatedRows ?? 0),
  };
}
