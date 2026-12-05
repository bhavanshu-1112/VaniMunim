import { randomUUID } from 'node:crypto';
import { DomainError, transitionWorkflow } from '../../../domain/index.js';
import type { DbConnection } from '../connection.js';

export interface ApprovalRecord {
  id: string;
  merchantId: string;
  workflowId: string;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  requestedBy: string;
  decidedBy: string | null;
  decisionNote: string | null;
  createdAt: Date;
  decidedAt: Date | null;
}

export class ApprovalRepository {
  constructor(private readonly conn: DbConnection) {}

  async createPendingApproval(params: {
    merchantId: string;
    workflowId: string;
    reason: string;
    requestedBy: string;
  }): Promise<ApprovalRecord> {
    const id = `apr-${randomUUID()}`;
    const row = await this.conn.db
      .insertInto('approvals')
      .values({
        id,
        merchant_id: params.merchantId,
        workflow_id: params.workflowId,
        reason: params.reason,
        status: 'PENDING',
        requested_by: params.requestedBy,
        decided_by: null,
        decision_note: null,
        decided_at: null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    return this.mapRow(row);
  }

  async listPending(merchantId: string): Promise<ApprovalRecord[]> {
    const rows = await this.conn.db
      .selectFrom('approvals')
      .selectAll()
      .where('merchant_id', '=', merchantId)
      .where('status', '=', 'PENDING')
      .orderBy('created_at', 'desc')
      .execute();
    return rows.map((r) => this.mapRow(r));
  }

  async markRejected(params: {
    merchantId: string;
    approvalId: string;
    decidedBy: string;
    decisionNote?: string;
  }): Promise<ApprovalRecord> {
    return this.conn.db.transaction().execute(async (trx) => {
      const apr = await trx
        .selectFrom('approvals')
        .selectAll()
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.approvalId)
        .forUpdate()
        .executeTakeFirst();
      if (!apr || apr.status !== 'PENDING') {
        throw new DomainError({
          code: 'INVALID_STATE_TRANSITION',
          safeMessage: 'Approval is not pending.',
        });
      }
      const wf = await trx
        .selectFrom('workflows')
        .select(['state'])
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', apr.workflow_id)
        .forUpdate()
        .executeTakeFirstOrThrow();
      const nextState = transitionWorkflow(wf.state, 'OWNER_REJECT');

      await trx
        .updateTable('workflows')
        .set({ state: nextState })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', apr.workflow_id)
        .execute();

      const updated = await trx
        .updateTable('approvals')
        .set({
          status: 'REJECTED',
          decided_by: params.decidedBy,
          decision_note: params.decisionNote ?? null,
          decided_at: new Date(),
        })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.approvalId)
        .returningAll()
        .executeTakeFirstOrThrow();
      return this.mapRow(updated);
    });
  }

  async markApprovedRecord(params: {
    merchantId: string;
    approvalId: string;
    decidedBy: string;
    decisionNote?: string;
  }): Promise<ApprovalRecord> {
    const updated = await this.conn.db
      .updateTable('approvals')
      .set({
        status: 'APPROVED',
        decided_by: params.decidedBy,
        decision_note: params.decisionNote ?? null,
        decided_at: new Date(),
      })
      .where('merchant_id', '=', params.merchantId)
      .where('id', '=', params.approvalId)
      .where('status', '=', 'PENDING')
      .returningAll()
      .executeTakeFirst();
    if (!updated) {
      throw new DomainError({
        code: 'INVALID_STATE_TRANSITION',
        safeMessage: 'Approval is not pending.',
      });
    }
    return this.mapRow(updated);
  }

  private mapRow(row: {
    id: string;
    merchant_id: string;
    workflow_id: string;
    reason: string;
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
    requested_by: string;
    decided_by: string | null;
    decision_note: string | null;
    created_at: Date | string;
    decided_at: Date | string | null;
  }): ApprovalRecord {
    return {
      id: row.id,
      merchantId: row.merchant_id,
      workflowId: row.workflow_id,
      reason: row.reason,
      status: row.status,
      requestedBy: row.requested_by,
      decidedBy: row.decided_by,
      decisionNote: row.decision_note,
      createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
      decidedAt: row.decided_at
        ? row.decided_at instanceof Date
          ? row.decided_at
          : new Date(row.decided_at)
        : null,
    };
  }
}
