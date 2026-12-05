import { randomUUID } from 'node:crypto';
import { addPaise, subPaise, transitionWorkflow } from '../../../domain/index.js';
import { toInt, type DbConnection } from '../connection.js';
import { checkIdempotency, saveIdempotency, type CommitResult } from './idempotencyHelper.js';
import { applySaleLines, type SaleLineCommit } from './stockTxRepo.js';

export type { SaleLineCommit, StockAdjustmentCommit } from './stockTxRepo.js';

export class TransactionRepository {
  constructor(private readonly conn: DbConnection) {}

  async commitCreditSale(params: {
    merchantId: string;
    workflowId: string;
    customerId: string;
    lines: ReadonlyArray<SaleLineCommit>;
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

      const totalPaise = await applySaleLines(
        trx,
        params.merchantId,
        params.workflowId,
        params.lines,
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
      await saveIdempotency(trx, params.merchantId, params.idempotencyKey, 'CREDIT_SALE', result);
      return result;
    });
  }

  async commitPaymentReceived(params: {
    merchantId: string;
    workflowId: string;
    customerId: string;
    amountPaise: number;
    idempotencyKey: string;
    note?: string;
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
      const cust = await trx
        .selectFrom('customers')
        .select(['balance_paise'])
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.customerId)
        .forUpdate()
        .executeTakeFirstOrThrow();

      const newBalancePaise = subPaise(toInt(cust.balance_paise), params.amountPaise);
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
          entry_type: 'PAYMENT_RECEIVED',
          amount_paise: -params.amountPaise,
          note: params.note ?? null,
        })
        .execute();
      await trx
        .updateTable('workflows')
        .set({ state: nextState, total_paise: params.amountPaise, committed_at: new Date() })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.workflowId)
        .execute();

      const result: CommitResult = {
        workflowId: params.workflowId,
        state: 'COMMITTED',
        totalPaise: params.amountPaise,
        newBalancePaise,
        idempotentReplay: false,
      };
      await saveIdempotency(
        trx,
        params.merchantId,
        params.idempotencyKey,
        'PAYMENT_RECEIVED',
        result,
      );
      return result;
    });
  }
}
