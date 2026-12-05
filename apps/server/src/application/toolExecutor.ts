import {
  TOOL_ARG_SCHEMAS,
  ToolNameSchema,
  type ToolName,
  type ToolResult,
} from '@vanimunim/shared';
import { DomainError, toSafeErrorPayload } from '../domain/index.js';
import type { DbConnection } from '../infrastructure/db/connection.js';
import { ApprovalRepository } from '../infrastructure/db/repositories/approvalRepo.js';
import { CatalogRepository } from '../infrastructure/db/repositories/catalogRepo.js';
import { ReversalRepository } from '../infrastructure/db/repositories/reversalRepo.js';
import { StockTransactionRepository } from '../infrastructure/db/repositories/stockTxRepo.js';
import { TransactionRepository } from '../infrastructure/db/repositories/transactionRepo.js';
import { WorkflowRepository } from '../infrastructure/db/repositories/workflowRepo.js';
import { handleCancelProposal, handleConfirmProposal } from './commitHandlers.js';
import {
  handleProposeCreditSale,
  handleProposePaymentReceived,
  handleProposeStockUpdate,
} from './proposalHandlers.js';
import { QueryHandlers } from './queryHandlers.js';
import { assertToolAllowed } from './rbac.js';
import { handleProposeUndo, handleReviseProposal } from './revisionHandlers.js';
import type { ToolExecutionContext } from './sessionContext.js';

type ToolHandler = (args: unknown, ctx: ToolExecutionContext) => Promise<ToolResult>;

export class ToolExecutor {
  public readonly catalog: CatalogRepository;
  public readonly workflows: WorkflowRepository;
  public readonly txRepo: TransactionRepository;
  public readonly stockTxRepo: StockTransactionRepository;
  public readonly revRepo: ReversalRepository;
  public readonly aprRepo: ApprovalRepository;
  private readonly handlers: Record<ToolName, ToolHandler>;

  constructor(private readonly conn: DbConnection) {
    this.catalog = new CatalogRepository(conn);
    this.workflows = new WorkflowRepository(conn);
    this.txRepo = new TransactionRepository(conn);
    this.stockTxRepo = new StockTransactionRepository(conn);
    this.revRepo = new ReversalRepository(conn);
    this.aprRepo = new ApprovalRepository(conn);

    const pDeps = { catalog: this.catalog, workflows: this.workflows };
    const queries = new QueryHandlers(this.catalog, this.conn);
    const cDeps = {
      workflows: this.workflows,
      txRepo: this.txRepo,
      stockTxRepo: this.stockTxRepo,
      revRepo: this.revRepo,
      aprRepo: this.aprRepo,
    };

    this.handlers = {
      find_customer: (a, ctx) => queries.findCustomer(ctx, (a as { query: string }).query),
      find_item: (a, ctx) => queries.findItem(ctx, (a as { query: string }).query),
      get_customer_balance: (a, ctx) =>
        queries.getCustomerBalance(ctx, (a as { customer_id: string }).customer_id),
      check_stock: (a, ctx) => queries.checkStock(ctx, (a as { item_id: string }).item_id),
      get_daily_summary: (_a, ctx) => queries.getDailySummary(ctx),
      propose_credit_sale: (a, ctx) =>
        handleProposeCreditSale(pDeps, ctx, a as Parameters<typeof handleProposeCreditSale>[2]),
      propose_payment_received: (a, ctx) =>
        handleProposePaymentReceived(
          pDeps,
          ctx,
          a as Parameters<typeof handleProposePaymentReceived>[2],
        ),
      propose_stock_update: (a, ctx) =>
        handleProposeStockUpdate(pDeps, ctx, a as Parameters<typeof handleProposeStockUpdate>[2]),
      revise_proposal: (a, ctx) =>
        handleReviseProposal(pDeps, ctx, a as Parameters<typeof handleReviseProposal>[2]),
      confirm_proposal: (a, ctx) =>
        handleConfirmProposal(cDeps, ctx, (a as { proposal_id: string }).proposal_id),
      cancel_proposal: (a, ctx) =>
        handleCancelProposal(cDeps, ctx, (a as { proposal_id: string }).proposal_id),
      undo_transaction: (a, ctx) => handleProposeUndo(pDeps, ctx, a as { workflow_id?: string }),
    };
  }

  async execute(
    rawToolName: string,
    rawArgs: unknown,
    ctx: ToolExecutionContext,
  ): Promise<ToolResult> {
    const startMs = Date.now();
    try {
      const parsedName = ToolNameSchema.safeParse(rawToolName);
      if (!parsedName.success) {
        throw new DomainError({
          code: 'FORBIDDEN',
          safeMessage: `Unknown or disallowed tool: ${rawToolName}`,
        });
      }
      const toolName = parsedName.data;
      assertToolAllowed(ctx.role, toolName);

      const schema = TOOL_ARG_SCHEMAS[toolName];
      const parsedArgs = schema.safeParse(rawArgs ?? {});
      if (!parsedArgs.success) {
        throw new DomainError({
          code: 'VALIDATION_ERROR',
          safeMessage: 'Invalid tool arguments.',
          details: { issue: parsedArgs.error.issues[0]?.message ?? 'validation_failed' },
        });
      }

      const result = await this.handlers[toolName](parsedArgs.data, ctx);
      await this.recordStepIfWorkflow(result.workflow_id, ctx, toolName, Date.now() - startMs);
      return result;
    } catch (err) {
      const safe = toSafeErrorPayload(err);
      return {
        ok: false,
        data: safe.details ?? {},
        speakable: safe.speakable,
        lang_hint: ctx.langHint,
        error_code: safe.code,
      };
    }
  }

  private async recordStepIfWorkflow(
    workflowId: string | undefined,
    ctx: ToolExecutionContext,
    toolName: ToolName,
    durationMs: number,
  ): Promise<void> {
    if (!workflowId) return;
    await this.workflows
      .appendStep({
        workflowId,
        actorType: 'AGENT',
        actorId: ctx.userId,
        action: `TOOL_${toolName.toUpperCase()}`,
        detailJson: { sessionId: ctx.sessionId, toolCallId: ctx.toolCallId },
        durationMs,
        isException: false,
      })
      .catch(() => {});
  }
}
