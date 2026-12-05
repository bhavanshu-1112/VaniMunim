import { randomUUID } from 'node:crypto';
import type { WorkflowState, WorkflowType } from '@vanimunim/shared';
import {
  DomainError,
  buildLinesKey,
  transitionWorkflow,
  type DuplicateSignature,
  type WorkflowEvent,
} from '../../../domain/index.js';
import { toInt, type DbConnection } from '../connection.js';

export interface WorkflowRecord {
  id: string;
  merchantId: string;
  sessionId: string;
  createdByUserId: string;
  type: WorkflowType;
  state: WorkflowState;
  customerId: string | null;
  totalPaise: number;
  proposalJson: Record<string, unknown>;
  readbackText: string | null;
  readbackDeliveredAt: Date | null;
  createdAt: Date;
  committedAt: Date | null;
  reversedAt: Date | null;
  expiresAt: Date | null;
}

export interface WorkflowStepInput {
  workflowId: string;
  actorType: 'AGENT' | 'SYSTEM' | 'HUMAN';
  actorId: string;
  action: string;
  detailJson?: Record<string, unknown>;
  durationMs?: number;
  isException?: boolean;
}

function toDateOrNull(v: Date | string | null): Date | null {
  if (!v) return null;
  return v instanceof Date ? v : new Date(v);
}

export class WorkflowRepository {
  constructor(private readonly conn: DbConnection) {}

  async createWorkflow(input: {
    id?: string;
    merchantId: string;
    sessionId: string;
    createdByUserId: string;
    type: WorkflowType;
    state?: WorkflowState;
    customerId?: string | null;
    totalPaise: number;
    proposalJson: Record<string, unknown>;
    readbackText?: string | null;
  }): Promise<WorkflowRecord> {
    const id = input.id ?? `wf-${randomUUID()}`;
    const state = input.state ?? 'DRAFT';
    const row = await this.conn.db
      .insertInto('workflows')
      .values({
        id,
        merchant_id: input.merchantId,
        session_id: input.sessionId,
        created_by_user_id: input.createdByUserId,
        type: input.type,
        state,
        customer_id: input.customerId ?? null,
        total_paise: input.totalPaise,
        proposal_json: JSON.stringify(input.proposalJson),
        readback_text: input.readbackText ?? null,
        readback_delivered_at: null,
        committed_at: null,
        reversed_at: null,
        expires_at: new Date(Date.now() + 30 * 60_000),
      })
      .returningAll()
      .executeTakeFirstOrThrow();

    return this.mapRow(row);
  }

  async getById(merchantId: string, workflowId: string): Promise<WorkflowRecord | null> {
    const row = await this.conn.db
      .selectFrom('workflows')
      .selectAll()
      .where('merchant_id', '=', merchantId)
      .where('id', '=', workflowId)
      .executeTakeFirst();
    return row ? this.mapRow(row) : null;
  }

  async transitionAndMarkReadback(params: {
    merchantId: string;
    workflowId: string;
    event: WorkflowEvent;
    readbackText?: string;
    proposalPatch?: Record<string, unknown>;
    totalPaise?: number;
  }): Promise<WorkflowRecord> {
    return this.conn.db.transaction().execute(async (trx) => {
      const current = await trx
        .selectFrom('workflows')
        .selectAll()
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.workflowId)
        .forUpdate()
        .executeTakeFirst();

      if (!current) {
        throw new DomainError({ code: 'ENTITY_NOT_FOUND', safeMessage: 'Workflow not found.' });
      }
      const nextState = transitionWorkflow(current.state, params.event);
      const updated = await trx
        .updateTable('workflows')
        .set({
          state: nextState,
          ...(params.readbackText !== undefined ? { readback_text: params.readbackText } : {}),
          ...(params.event === 'DELIVER_READBACK' ? { readback_delivered_at: new Date() } : {}),
          ...(params.proposalPatch !== undefined
            ? { proposal_json: JSON.stringify(params.proposalPatch) }
            : {}),
          ...(params.totalPaise !== undefined ? { total_paise: params.totalPaise } : {}),
        })
        .where('merchant_id', '=', params.merchantId)
        .where('id', '=', params.workflowId)
        .where('state', '=', current.state)
        .returningAll()
        .executeTakeFirst();

      if (!updated) {
        throw new DomainError({
          code: 'INVALID_STATE_TRANSITION',
          safeMessage: 'Workflow state changed concurrently.',
        });
      }
      return this.mapRow(updated);
    });
  }

  async appendStep(step: WorkflowStepInput): Promise<void> {
    const existing = await this.conn.db
      .selectFrom('workflow_steps')
      .select('seq')
      .where('workflow_id', '=', step.workflowId)
      .orderBy('seq', 'desc')
      .limit(1)
      .executeTakeFirst();
    const nextSeq = (existing?.seq ?? 0) + 1;
    await this.conn.db
      .insertInto('workflow_steps')
      .values({
        id: `step-${randomUUID()}`,
        workflow_id: step.workflowId,
        seq: nextSeq,
        actor_type: step.actorType,
        actor_id: step.actorId,
        action: step.action,
        detail_json: JSON.stringify(step.detailJson ?? {}),
        duration_ms: step.durationMs ?? 0,
        is_exception: step.isException ?? false,
      })
      .execute();
  }

  async listRecentCommittedSales(
    merchantId: string,
    customerId: string,
    sinceDate: Date,
  ): Promise<DuplicateSignature[]> {
    const rows = await this.conn.db
      .selectFrom('workflows')
      .select(['customer_id', 'proposal_json', 'committed_at'])
      .where('merchant_id', '=', merchantId)
      .where('customer_id', '=', customerId)
      .where('state', '=', 'COMMITTED')
      .where('type', 'in', ['CREDIT_SALE', 'MULTI_ACTION'])
      .where('committed_at', '>=', sinceDate)
      .execute();

    const sigs: DuplicateSignature[] = [];
    for (const r of rows) {
      const parsed =
        typeof r.proposal_json === 'string'
          ? (JSON.parse(r.proposal_json) as Record<string, unknown>)
          : r.proposal_json;
      const lines = Array.isArray(parsed.lines)
        ? (parsed.lines as Array<{ itemId: string; requestedQtyMilli: number }>)
        : [];
      const committedAt = toDateOrNull(r.committed_at);
      if (r.customer_id && lines.length > 0 && committedAt) {
        sigs.push({
          customerId: r.customer_id,
          linesKey: buildLinesKey(lines),
          createdAtMs: committedAt.getTime(),
        });
      }
    }
    return sigs;
  }

  async getLatestCommittedWorkflow(merchantId: string): Promise<WorkflowRecord | null> {
    const row = await this.conn.db
      .selectFrom('workflows')
      .selectAll()
      .where('merchant_id', '=', merchantId)
      .where('state', '=', 'COMMITTED')
      .orderBy('committed_at', 'desc')
      .limit(1)
      .executeTakeFirst();
    return row ? this.mapRow(row) : null;
  }

  async getOpenProposalForSession(
    merchantId: string,
    sessionId: string,
  ): Promise<WorkflowRecord | null> {
    const row = await this.conn.db
      .selectFrom('workflows')
      .selectAll()
      .where('merchant_id', '=', merchantId)
      .where('session_id', '=', sessionId)
      .where('state', 'in', ['AWAITING_CONFIRMATION', 'AWAITING_APPROVAL'])
      .orderBy('created_at', 'desc')
      .limit(1)
      .executeTakeFirst();
    return row ? this.mapRow(row) : null;
  }

  private mapRow(row: {
    id: string;
    merchant_id: string;
    session_id: string;
    created_by_user_id: string;
    type: WorkflowType;
    state: WorkflowState;
    customer_id: string | null;
    total_paise: string | number;
    proposal_json: Record<string, unknown> | string;
    readback_text: string | null;
    readback_delivered_at: Date | string | null;
    created_at: Date | string;
    committed_at: Date | string | null;
    reversed_at: Date | string | null;
    expires_at: Date | string | null;
  }): WorkflowRecord {
    const proposalJson =
      typeof row.proposal_json === 'string'
        ? (JSON.parse(row.proposal_json) as Record<string, unknown>)
        : row.proposal_json;
    return {
      id: row.id,
      merchantId: row.merchant_id,
      sessionId: row.session_id,
      createdByUserId: row.created_by_user_id,
      type: row.type,
      state: row.state,
      customerId: row.customer_id,
      totalPaise: toInt(row.total_paise),
      proposalJson,
      readbackText: row.readback_text,
      readbackDeliveredAt: toDateOrNull(row.readback_delivered_at),
      createdAt: toDateOrNull(row.created_at) ?? new Date(),
      committedAt: toDateOrNull(row.committed_at),
      reversedAt: toDateOrNull(row.reversed_at),
      expiresAt: toDateOrNull(row.expires_at),
    };
  }
}
