import type { ToolResult } from '@vanimunim/shared';
import { DomainError, formatINR } from '../domain/index.js';
import type { ApprovalRepository } from '../infrastructure/db/repositories/approvalRepo.js';
import type { ReversalRepository } from '../infrastructure/db/repositories/reversalRepo.js';
import type { StockTransactionRepository } from '../infrastructure/db/repositories/stockTxRepo.js';
import type {
  SaleLineCommit,
  StockAdjustmentCommit,
  TransactionRepository,
} from '../infrastructure/db/repositories/transactionRepo.js';
import type {
  WorkflowRecord,
  WorkflowRepository,
} from '../infrastructure/db/repositories/workflowRepo.js';
import { verifyConfirmationGate } from './confirmationGate.js';
import { assertOwnerRole } from './rbac.js';
import { unwrapDbText, type ToolExecutionContext } from './sessionContext.js';

export interface CommitDeps {
  workflows: WorkflowRepository;
  txRepo: TransactionRepository;
  stockTxRepo: StockTransactionRepository;
  revRepo: ReversalRepository;
  aprRepo: ApprovalRepository;
}

type WriteResult = { state: 'COMMITTED' | 'REVERSED'; speakable: string };

async function commitCreditSaleWrite(
  deps: CommitDeps,
  wf: WorkflowRecord,
  fromApproval: boolean,
  key: string,
): Promise<WriteResult> {
  const p = wf.proposalJson;
  const res = await deps.txRepo.commitCreditSale({
    merchantId: wf.merchantId,
    workflowId: wf.id,
    customerId: String(p.customerId),
    lines: (p.lines as SaleLineCommit[]) ?? [],
    idempotencyKey: key,
    note: unwrapDbText(p.note) || undefined,
    fromApproval,
  });
  return {
    state: 'COMMITTED',
    speakable: `Entry pakki ho gayi. ${formatINR(res.totalPaise)} likh diya gaya hai.`,
  };
}

async function commitMultiActionWrite(
  deps: CommitDeps,
  wf: WorkflowRecord,
  fromApproval: boolean,
  key: string,
): Promise<WriteResult> {
  const p = wf.proposalJson;
  const res = await deps.stockTxRepo.commitMultiAction({
    merchantId: wf.merchantId,
    workflowId: wf.id,
    customerId: String(p.customerId),
    saleLines: (p.lines as SaleLineCommit[]) ?? [],
    stockAdjustments: (p.stockAdjustments as StockAdjustmentCommit[]) ?? [],
    idempotencyKey: key,
    note: unwrapDbText(p.note) || undefined,
    fromApproval,
  });
  return {
    state: 'COMMITTED',
    speakable: `Udhaar aur stock dono update ho gaye. Kul ${formatINR(res.totalPaise)}.`,
  };
}

async function commitPaymentWrite(
  deps: CommitDeps,
  wf: WorkflowRecord,
  _fromApproval: boolean,
  key: string,
): Promise<WriteResult> {
  const p = wf.proposalJson;
  const res = await deps.txRepo.commitPaymentReceived({
    merchantId: wf.merchantId,
    workflowId: wf.id,
    customerId: String(p.customerId),
    amountPaise: Number(p.amountPaise),
    idempotencyKey: key,
    note: unwrapDbText(p.note) || undefined,
  });
  return {
    state: 'COMMITTED',
    speakable: `Vasooli ${formatINR(res.totalPaise)} jama ho gayi. Naya baaki ${formatINR(res.newBalancePaise ?? 0)}.`,
  };
}

async function commitStockWrite(
  deps: CommitDeps,
  wf: WorkflowRecord,
  _fromApproval: boolean,
  key: string,
): Promise<WriteResult> {
  const p = wf.proposalJson;
  await deps.stockTxRepo.commitStockUpdate({
    merchantId: wf.merchantId,
    workflowId: wf.id,
    adjustments: (p.adjustments as StockAdjustmentCommit[]) ?? [],
    idempotencyKey: key,
  });
  return { state: 'COMMITTED', speakable: 'Stock update ho gaya hai.' };
}

async function commitUndoWrite(deps: CommitDeps, wf: WorkflowRecord): Promise<WriteResult> {
  const p = wf.proposalJson;
  await deps.revRepo.reverseWorkflow({
    merchantId: wf.merchantId,
    targetWorkflowId: String(p.targetWorkflowId),
    undoWorkflowId: wf.id,
    idempotencyKey: `undo-${wf.id}`,
  });
  return { state: 'REVERSED', speakable: 'Pichli entry wapas (reverse) kar di gayi hai.' };
}

const WRITE_HANDLERS = {
  CREDIT_SALE: commitCreditSaleWrite,
  MULTI_ACTION: commitMultiActionWrite,
  PAYMENT_RECEIVED: commitPaymentWrite,
  STOCK_UPDATE: commitStockWrite,
  UNDO: (deps: CommitDeps, wf: WorkflowRecord) => commitUndoWrite(deps, wf),
};

async function executeConfirmedWrite(
  deps: CommitDeps,
  wf: WorkflowRecord,
  fromApproval = false,
): Promise<WriteResult> {
  const key = `${fromApproval ? 'apr' : 'conf'}-${wf.id}`;
  return WRITE_HANDLERS[wf.type](deps, wf, fromApproval, key);
}

export async function handleConfirmProposal(
  deps: CommitDeps,
  ctx: ToolExecutionContext,
  proposalId: string,
): Promise<ToolResult> {
  const wf = await deps.workflows.getById(ctx.merchantId, proposalId);
  if (!wf) {
    throw new DomainError({
      code: 'CONFIRMATION_NOT_VERIFIED',
      safeMessage: 'Proposal not found.',
    });
  }

  const proofMode = verifyConfirmationGate({
    workflowId: wf.id,
    workflowMerchantId: wf.merchantId,
    workflowSessionId: wf.sessionId,
    sessionMerchantId: ctx.merchantId,
    sessionId: ctx.sessionId,
    state: wf.state,
    readbackDeliveredAtMs: wf.readbackDeliveredAt ? wf.readbackDeliveredAt.getTime() : null,
    expiresAtMs: wf.expiresAt ? wf.expiresAt.getTime() : null,
    latestUserTranscript: ctx.latestUserTranscript,
    tapConfirmation: ctx.tapConfirmation,
  });

  await deps.workflows.appendStep({
    workflowId: wf.id,
    actorType: 'HUMAN',
    actorId: ctx.userId,
    action: `CONFIRMED_${proofMode}`,
  });

  const requiresApproval = wf.proposalJson.requiresOwnerApproval === true;
  if (requiresApproval) {
    const reasons = Array.isArray(wf.proposalJson.approvalReasons)
      ? (wf.proposalJson.approvalReasons as string[]).join(', ')
      : 'POLICY_APPROVAL';
    await deps.workflows.transitionAndMarkReadback({
      merchantId: ctx.merchantId,
      workflowId: wf.id,
      event: 'REQUIRE_APPROVAL',
    });
    const apr = await deps.aprRepo.createPendingApproval({
      merchantId: ctx.merchantId,
      workflowId: wf.id,
      reason: reasons,
      requestedBy: ctx.userId,
    });
    const speakable =
      'Credit limit paar hone ke kaaran owner approval ke liye bhej diya gaya hai. Jab malik approve karenge main bata dunga.';
    ctx.onProposalUpdate?.(null);
    return {
      ok: true,
      workflow_id: wf.id,
      state: 'AWAITING_APPROVAL',
      data: { approval_id: apr.id, reason: reasons },
      speakable,
      lang_hint: ctx.langHint,
    };
  }

  const outcome = await executeConfirmedWrite(deps, wf, false);
  ctx.onProposalUpdate?.(null);
  return {
    ok: true,
    workflow_id: wf.id,
    state: outcome.state,
    data: { workflow_id: wf.id, proof: proofMode },
    speakable: outcome.speakable,
    lang_hint: ctx.langHint,
  };
}

export async function handleCancelProposal(
  deps: CommitDeps,
  ctx: ToolExecutionContext,
  proposalId: string,
): Promise<ToolResult> {
  const wf = await deps.workflows.getById(ctx.merchantId, proposalId);
  if (!wf || wf.sessionId !== ctx.sessionId) {
    throw new DomainError({ code: 'ENTITY_NOT_FOUND', safeMessage: 'Proposal not found.' });
  }
  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: wf.id,
    event: 'CANCEL',
  });
  ctx.onProposalUpdate?.(null);
  return {
    ok: true,
    workflow_id: wf.id,
    state: 'CANCELLED',
    data: { workflow_id: wf.id },
    speakable: 'Theek hai, yeh entry cancel kar di gayi hai.',
    lang_hint: ctx.langHint,
  };
}

export async function ownerDecideApproval(
  deps: CommitDeps,
  params: {
    merchantId: string;
    approvalId: string;
    actorUserId: string;
    actorRole: 'shopkeeper' | 'owner';
    decision: 'APPROVED' | 'REJECTED';
    note?: string;
  },
): Promise<{
  workflowId: string;
  sessionId: string;
  status: 'APPROVED' | 'REJECTED';
  announcement: string;
}> {
  assertOwnerRole(params.actorRole);

  if (params.decision === 'REJECTED') {
    const apr = await deps.aprRepo.markRejected({
      merchantId: params.merchantId,
      approvalId: params.approvalId,
      decidedBy: params.actorUserId,
      decisionNote: params.note,
    });
    const wf = await deps.workflows.getById(params.merchantId, apr.workflowId);
    await deps.workflows.appendStep({
      workflowId: apr.workflowId,
      actorType: 'HUMAN',
      actorId: params.actorUserId,
      action: 'OWNER_REJECTED',
      detailJson: { note: params.note ?? '' },
      isException: true,
    });
    return {
      workflowId: apr.workflowId,
      sessionId: wf?.sessionId ?? '',
      status: 'REJECTED',
      announcement: 'Malik ne yeh udhaar entry reject kar di hai.',
    };
  }

  const pending = await deps.aprRepo.listPending(params.merchantId);
  const aprTarget = pending.find((a) => a.id === params.approvalId);
  if (!aprTarget) {
    throw new DomainError({
      code: 'INVALID_STATE_TRANSITION',
      safeMessage: 'Approval is not pending.',
    });
  }
  const wf = await deps.workflows.getById(params.merchantId, aprTarget.workflowId);
  if (!wf || wf.state !== 'AWAITING_APPROVAL') {
    throw new DomainError({
      code: 'INVALID_STATE_TRANSITION',
      safeMessage: 'Workflow is not awaiting approval.',
    });
  }
  await executeConfirmedWrite(deps, wf, true);
  const apr = await deps.aprRepo.markApprovedRecord({
    merchantId: params.merchantId,
    approvalId: params.approvalId,
    decidedBy: params.actorUserId,
    decisionNote: params.note,
  });
  await deps.workflows.appendStep({
    workflowId: apr.workflowId,
    actorType: 'HUMAN',
    actorId: params.actorUserId,
    action: 'OWNER_APPROVED',
    detailJson: { note: params.note ?? '' },
  });
  return {
    workflowId: apr.workflowId,
    sessionId: wf.sessionId,
    status: 'APPROVED',
    announcement: `Malik ne entry approve kar di hai. ${formatINR(wf.totalPaise)} khate mein likh diya gaya hai.`,
  };
}
