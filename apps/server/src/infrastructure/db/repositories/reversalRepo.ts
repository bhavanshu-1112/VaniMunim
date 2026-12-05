import { randomUUID } from 'node:crypto';
import type { Transaction } from 'kysely';
import {
  DomainError,
  addMilli,
  addPaise,
  evaluateUndoRules,
  subMilli,
  toMilliUnits,
  toNumericString,
  transitionWorkflow,
} from '../../../domain/index.js';
import { toInt, type DbConnection } from '../connection.js';
import type { Database } from '../types.js';
import { checkIdempotency, saveIdempotency, type CommitResult } from './idempotencyHelper.js';

async function reverseLedgerEntries(
  trx: Transaction<Database>,
  merchantId: string,
  targetWorkflowId: string,
): Promise<number | undefined> {
  const ledgerRows = await trx
    .selectFrom('ledger_entries')
    .select(['customer_id', 'amount_paise'])
    .where('merchant_id', '=', merchantId)
    .where('workflow_id', '=', targetWorkflowId)
    .execute();

  let latestBalance: number | undefined;
  for (const le of ledgerRows) {
    const cust = await trx
      .selectFrom('customers')
      .select(['balance_paise'])
      .where('merchant_id', '=', merchantId)
      .where('id', '=', le.customer_id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const revAmount = -toInt(le.amount_paise);
    latestBalance = addPaise(toInt(cust.balance_paise), revAmount);
    await trx
      .updateTable('customers')
      .set({ balance_paise: latestBalance })
      .where('merchant_id', '=', merchantId)
      .where('id', '=', le.customer_id)
      .execute();
    await trx
      .insertInto('ledger_entries')
      .values({
        id: `le-${randomUUID()}`,
        merchant_id: merchantId,
        customer_id: le.customer_id,
        workflow_id: targetWorkflowId,
        entry_type: 'REVERSAL',
        amount_paise: revAmount,
        note: `Undo reversal of ${targetWorkflowId}`,
      })
      .execute();
  }
  return latestBalance;
}

async function reverseStockMovements(
  trx: Transaction<Database>,
  merchantId: string,
  targetWorkflowId: string,
): Promise<void> {
  const movRows = await trx
    .selectFrom('stock_movements')
    .select(['item_id', 'delta'])
    .where('merchant_id', '=', merchantId)
    .where('workflow_id', '=', targetWorkflowId)
    .orderBy('item_id', 'asc')
    .execute();

  for (const mov of movRows) {
    const stockRow = await trx
      .selectFrom('stock_levels')
      .select(['qty'])
      .where('merchant_id', '=', merchantId)
      .where('item_id', '=', mov.item_id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const rawDelta = String(mov.delta);
    const isNeg = rawDelta.startsWith('-');
    const absMilli = toMilliUnits(isNeg ? rawDelta.slice(1) : rawDelta);
    const curMilli = toMilliUnits(stockRow.qty);
    const nextMilli = isNeg ? addMilli(curMilli, absMilli) : subMilli(curMilli, absMilli);
    const compDeltaStr = isNeg ? toNumericString(absMilli) : `-${toNumericString(absMilli)}`;

    await trx
      .updateTable('stock_levels')
      .set({ qty: toNumericString(nextMilli), updated_at: new Date() })
      .where('merchant_id', '=', merchantId)
      .where('item_id', '=', mov.item_id)
      .execute();
    await trx
      .insertInto('stock_movements')
      .values({
        id: `sm-${randomUUID()}`,
        merchant_id: merchantId,
        item_id: mov.item_id,
        workflow_id: targetWorkflowId,
        delta: compDeltaStr,
        reason: 'UNDO_REVERSAL',
      })
      .execute();
  }
}

export class ReversalRepository {
  constructor(private readonly conn: DbConnection) {}

  async reverseWorkflow(params: {
    merchantId: string;
    targetWorkflowId: string;
    undoWorkflowId?: string;
    idempotencyKey: string;
    undoWindowMinutes?: number;
    nowMs?: number;
  }): Promise<CommitResult> {
    return this.conn.db.transaction().execute(async (trx) => {
      const replay = await checkIdempotency(trx, params.merchantId, params.idempotencyKey);
      if (replay) return replay;

      const wf = await trx
        .selectFrom('workflows')
        .select(['state', 'committed_at', 'reversed_at', 'total_paise'])
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.targetWorkflowId)
        .forUpdate()
        .executeTakeFirst();

      if (!wf) {
        throw new DomainError({ code: 'ENTITY_NOT_FOUND', safeMessage: 'Workflow not found.' });
      }
      const committedAt = wf.committed_at ? new Date(wf.committed_at) : null;
      if (!committedAt) {
        throw new DomainError({
          code: 'INVALID_STATE_TRANSITION',
          safeMessage: 'Only committed workflows can be reversed.',
        });
      }

      evaluateUndoRules({
        committedAtMs: committedAt.getTime(),
        nowMs: params.nowMs ?? Date.now(),
        alreadyReversed: wf.state === 'REVERSED' || wf.reversed_at !== null,
        undoWindowMinutes: params.undoWindowMinutes,
      });
      const nextState = transitionWorkflow(wf.state, 'REVERSE');

      const latestBalance = await reverseLedgerEntries(
        trx,
        params.merchantId,
        params.targetWorkflowId,
      );
      await reverseStockMovements(trx, params.merchantId, params.targetWorkflowId);

      await trx
        .updateTable('workflows')
        .set({ state: nextState, reversed_at: new Date() })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.targetWorkflowId)
        .execute();

      if (params.undoWorkflowId) {
        await trx
          .updateTable('workflows')
          .set({ state: 'COMMITTED', committed_at: new Date() })
          .where('merchant_id', '=', params.merchantId)
          .where('id', '=', params.undoWorkflowId)
          .execute();
      }

      const result: CommitResult = {
        workflowId: params.targetWorkflowId,
        state: 'REVERSED',
        totalPaise: toInt(wf.total_paise),
        ...(latestBalance !== undefined ? { newBalancePaise: latestBalance } : {}),
        idempotentReplay: false,
      };
      await saveIdempotency(trx, params.merchantId, params.idempotencyKey, 'UNDO', result);
      return result;
    });
  }
}
