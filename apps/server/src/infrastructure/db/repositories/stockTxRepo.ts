import { randomUUID } from 'node:crypto';
import type { Transaction } from 'kysely';
import {
  addMilli,
  addPaise,
  multiplyPaiseByMilliQty,
  subMilli,
  toMilliUnits,
  toNumericString,
  transitionWorkflow,
} from '../../../domain/index.js';
import { toInt, type DbConnection } from '../connection.js';
import type { Database } from '../types.js';
import { checkIdempotency, saveIdempotency, type CommitResult } from './idempotencyHelper.js';

export interface SaleLineCommit {
  itemId: string;
  itemName: string;
  unit: string;
  requestedQtyMilli: number;
  unitPricePaise: number;
}

export interface StockAdjustmentCommit {
  itemId: string;
  deltaMilli: number;
  reason: string;
}

export async function applySaleLines(
  trx: Transaction<Database>,
  merchantId: string,
  workflowId: string,
  lines: ReadonlyArray<SaleLineCommit>,
): Promise<number> {
  const sorted = [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId));
  let totalPaise = 0;
  for (const line of sorted) {
    const stockRow = await trx
      .selectFrom('stock_levels')
      .select(['qty'])
      .where('merchant_id', '=', merchantId)
      .where('item_id', '=', line.itemId)
      .forUpdate()
      .executeTakeFirstOrThrow();

    const remainingMilli = subMilli(toMilliUnits(stockRow.qty), line.requestedQtyMilli);
    totalPaise = addPaise(
      totalPaise,
      multiplyPaiseByMilliQty(line.unitPricePaise, line.requestedQtyMilli),
    );
    await trx
      .updateTable('stock_levels')
      .set({ qty: toNumericString(remainingMilli), updated_at: new Date() })
      .where('merchant_id', '=', merchantId)
      .where('item_id', '=', line.itemId)
      .execute();
    await trx
      .insertInto('stock_movements')
      .values({
        id: `sm-${randomUUID()}`,
        merchant_id: merchantId,
        item_id: line.itemId,
        workflow_id: workflowId,
        delta: `-${toNumericString(line.requestedQtyMilli)}`,
        reason: 'CREDIT_SALE',
      })
      .execute();
  }
  return totalPaise;
}

export async function applyStockAdjustments(
  trx: Transaction<Database>,
  merchantId: string,
  workflowId: string,
  adjustments: ReadonlyArray<StockAdjustmentCommit>,
): Promise<void> {
  const sorted = [...adjustments].sort((a, b) => a.itemId.localeCompare(b.itemId));
  for (const adj of sorted) {
    const stockRow = await trx
      .selectFrom('stock_levels')
      .select(['qty'])
      .where('merchant_id', '=', merchantId)
      .where('item_id', '=', adj.itemId)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const curMilli = toMilliUnits(stockRow.qty);
    const nextMilli =
      adj.deltaMilli >= 0
        ? addMilli(curMilli, adj.deltaMilli)
        : subMilli(curMilli, -adj.deltaMilli);
    const deltaStr =
      adj.deltaMilli >= 0
        ? toNumericString(adj.deltaMilli)
        : `-${toNumericString(-adj.deltaMilli)}`;
    await trx
      .updateTable('stock_levels')
      .set({ qty: toNumericString(nextMilli), updated_at: new Date() })
      .where('merchant_id', '=', merchantId)
      .where('item_id', '=', adj.itemId)
      .execute();
    await trx
      .insertInto('stock_movements')
      .values({
        id: `sm-${randomUUID()}`,
        merchant_id: merchantId,
        item_id: adj.itemId,
        workflow_id: workflowId,
        delta: deltaStr,
        reason: adj.reason,
      })
      .execute();
  }
}

export class StockTransactionRepository {
  constructor(private readonly conn: DbConnection) {}

  async commitStockUpdate(params: {
    merchantId: string;
    workflowId: string;
    adjustments: ReadonlyArray<StockAdjustmentCommit>;
    idempotencyKey: string;
  }): Promise<CommitResult> {
    return this.conn.db.transaction().execute(async (trx) => {
      const replay = await checkIdempotency(trx, params.merchantId, params.idempotencyKey);
      if (replay) return replay;

      const wf = await trx
        .selectFrom('workflows')
        .select(['state'])
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.workflowId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const nextState = transitionWorkflow(wf.state, 'CONFIRM_COMMIT');
      await applyStockAdjustments(trx, params.merchantId, params.workflowId, params.adjustments);
      await trx
        .updateTable('workflows')
        .set({ state: nextState, committed_at: new Date() })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.workflowId)
        .execute();

      const result: CommitResult = {
        workflowId: params.workflowId,
        state: 'COMMITTED',
        totalPaise: 0,
        idempotentReplay: false,
      };
      await saveIdempotency(trx, params.merchantId, params.idempotencyKey, 'STOCK_UPDATE', result);
      return result;
    });
  }

  async commitMultiAction(params: {
    merchantId: string;
    workflowId: string;
    customerId: string;
    saleLines: ReadonlyArray<SaleLineCommit>;
    stockAdjustments: ReadonlyArray<StockAdjustmentCommit>;
    idempotencyKey: string;
    note?: string;
    fromApproval?: boolean;
  }): Promise<CommitResult> {
    return this.conn.db.transaction().execute(async (trx) => {
      const replay = await checkIdempotency(trx, params.merchantId, params.idempotencyKey);
      if (replay) return replay;

      const wf = await trx
        .selectFrom('workflows')
        .select(['state'])
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.workflowId)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const nextState = transitionWorkflow(
        wf.state,
        params.fromApproval ? 'OWNER_APPROVE' : 'CONFIRM_COMMIT',
      );
      const cust = await trx
        .selectFrom('customers')
        .select(['balance_paise'])
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.customerId)
        .forUpdate()
        .executeTakeFirstOrThrow();

      await applyStockAdjustments(
        trx,
        params.merchantId,
        params.workflowId,
        params.stockAdjustments,
      );
      const totalPaise = await applySaleLines(
        trx,
        params.merchantId,
        params.workflowId,
        params.saleLines,
      );
      const newBalancePaise = addPaise(toInt(cust.balance_paise), totalPaise);
      await trx
        .updateTable('customers')
        .set({ balance_paise: newBalancePaise })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.customerId)
        .execute();
      await trx
        .insertInto('ledger_entries')
        .values({
          id: `le-${randomUUID()}`,
          merchant_id: params.merchantId,
          customer_id: params.customerId,
          workflow_id: params.workflowId,
          entry_type: 'CREDIT_SALE',
          amount_paise: totalPaise,
          note: params.note ?? null,
        })
        .execute();
      await trx
        .updateTable('workflows')
        .set({ state: nextState, total_paise: totalPaise, committed_at: new Date() })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.workflowId)
        .execute();

      const result: CommitResult = {
        workflowId: params.workflowId,
        state: 'COMMITTED',
        totalPaise,
        newBalancePaise,
        idempotentReplay: false,
      };
      await saveIdempotency(trx, params.merchantId, params.idempotencyKey, 'MULTI_ACTION', result);
      return result;
    });
  }
}
