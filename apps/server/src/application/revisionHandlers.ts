import type { ProposalSnapshot, ToolResult } from '@vanimunim/shared';
import {
  DomainError,
  evaluateCreditSaleRules,
  evaluateUndoRules,
  formatINR,
  formatQuantityDisplay,
  multiplyPaiseByMilliQty,
  rupeesToPaise,
} from '../domain/index.js';
import type { CatalogRepository } from '../infrastructure/db/repositories/catalogRepo.js';
import type { WorkflowRepository } from '../infrastructure/db/repositories/workflowRepo.js';
import {
  buildUntrustedProposalNote,
  formatSaleLinesReadback,
  resolveCustomerOrThrow,
  resolveSaleLines,
} from './proposalHelpers.js';
import { unwrapDbText, type ToolExecutionContext } from './sessionContext.js';

export interface RevisionDeps {
  catalog: CatalogRepository;
  workflows: WorkflowRepository;
}

interface RevisePatch {
  customer_ref?: string;
  lines?: Array<{ item_ref: string; quantity: number }>;
  amount_rupees?: number;
  note?: string;
}

async function revisePayment(
  deps: RevisionDeps,
  ctx: ToolExecutionContext,
  wfId: string,
  prev: Record<string, unknown>,
  custId: string,
  fallbackPaise: number,
  patch: RevisePatch,
): Promise<ToolResult> {
  const amountPaise = patch.amount_rupees
    ? rupeesToPaise(patch.amount_rupees.toFixed(2))
    : fallbackPaise;
  const cust = await resolveCustomerOrThrow(deps.catalog, ctx.merchantId, custId);
  const readback = `Sudhar ke baad: ${cust.displayName} se ${formatINR(amountPaise)} jama likh doon?`;
  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: wfId,
    event: 'DELIVER_READBACK',
    readbackText: readback,
    totalPaise: amountPaise,
    proposalPatch: { ...prev, amountPaise },
  });
  return {
    ok: true,
    workflow_id: wfId,
    state: 'AWAITING_CONFIRMATION',
    data: { proposal_id: wfId, amount_paise: amountPaise },
    speakable: readback,
    lang_hint: ctx.langHint,
  };
}

export async function handleReviseProposal(
  deps: RevisionDeps,
  ctx: ToolExecutionContext,
  args: { proposal_id: string; patch: RevisePatch },
): Promise<ToolResult> {
  const wf = await deps.workflows.getById(ctx.merchantId, args.proposal_id);
  if (!wf || wf.sessionId !== ctx.sessionId) {
    throw new DomainError({ code: 'ENTITY_NOT_FOUND', safeMessage: 'Proposal not found.' });
  }
  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: wf.id,
    event: 'REVISE_PROPOSAL',
  });

  const prev = wf.proposalJson;
  const custId = args.patch.customer_ref
    ? (await resolveCustomerOrThrow(deps.catalog, ctx.merchantId, args.patch.customer_ref)).id
    : (wf.customerId ?? '');

  if (wf.type === 'PAYMENT_RECEIVED') {
    return revisePayment(deps, ctx, wf.id, prev, custId, wf.totalPaise, args.patch);
  }

  const cust = await resolveCustomerOrThrow(deps.catalog, ctx.merchantId, custId);
  const newLines = args.patch.lines
    ? await resolveSaleLines(deps.catalog, ctx.merchantId, args.patch.lines)
    : (prev.lines as Awaited<ReturnType<typeof resolveSaleLines>>);
  const ruleRes = evaluateCreditSaleRules({
    customerId: cust.id,
    currentBalancePaise: cust.balancePaise,
    creditLimitPaise: cust.creditLimitPaise,
    lines: newLines,
    recentSales: [],
    nowMs: Date.now(),
  });
  const readback = `Sudhar ke baad: ${cust.displayName} ke khate mein ${formatSaleLinesReadback(newLines)}, kul ${formatINR(ruleRes.totalPaise)} likh doon?`;

  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: wf.id,
    event: 'DELIVER_READBACK',
    readbackText: readback,
    totalPaise: ruleRes.totalPaise,
    proposalPatch: {
      ...prev,
      customerId: cust.id,
      customerName: cust.displayName,
      lines: newLines,
      requiresOwnerApproval: ruleRes.requiresOwnerApproval,
      approvalReasons: ruleRes.approvalReasons,
      ...(args.patch.note !== undefined ? buildUntrustedProposalNote(args.patch.note) : {}),
    },
  });

  const snapshot: ProposalSnapshot = {
    workflowId: wf.id,
    type: wf.type === 'MULTI_ACTION' ? 'MULTI_ACTION' : 'CREDIT_SALE',
    state: 'AWAITING_CONFIRMATION',
    customerId: cust.id,
    customerName: cust.displayName,
    lines: newLines.map((l) => ({
      itemId: l.itemId,
      itemName: l.itemName,
      unit: l.unit as ProposalSnapshot['lines'][number]['unit'],
      quantityDisplay: formatQuantityDisplay(l.requestedQtyMilli),
      requestedQtyMilli: l.requestedQtyMilli,
      unitPricePaise: l.unitPricePaise,
      lineTotalPaise: multiplyPaiseByMilliQty(l.unitPricePaise, l.requestedQtyMilli),
    })),
    totalPaise: ruleRes.totalPaise,
    balanceAfterPaise: ruleRes.newBalancePaise,
    requiresApproval: ruleRes.requiresOwnerApproval,
    approvalReasons: ruleRes.approvalReasons,
    readbackText: readback,
  };
  ctx.onProposalUpdate?.(snapshot);

  return {
    ok: true,
    workflow_id: wf.id,
    state: 'AWAITING_CONFIRMATION',
    data: { proposal_id: wf.id, total_paise: ruleRes.totalPaise },
    speakable: readback,
    lang_hint: ctx.langHint,
  };
}

export async function handleProposeUndo(
  deps: RevisionDeps,
  ctx: ToolExecutionContext,
  args: { workflow_id?: string },
): Promise<ToolResult> {
  const target = args.workflow_id
    ? await deps.workflows.getById(ctx.merchantId, args.workflow_id)
    : await deps.workflows.getLatestCommittedWorkflow(ctx.merchantId);

  if (!target || !target.committedAt) {
    throw new DomainError({
      code: 'ENTITY_NOT_FOUND',
      safeMessage: 'No recent committed entry found to undo.',
      speakable: 'Pichli koi committed entry nahi mili.',
      langHint: ctx.langHint,
    });
  }
  evaluateUndoRules({
    committedAtMs: target.committedAt.getTime(),
    nowMs: Date.now(),
    alreadyReversed: target.state === 'REVERSED' || target.reversedAt !== null,
  });

  const customerName = unwrapDbText(target.proposalJson.customerName) || 'entry';
  const readback = `Kya main ${customerName} ki ${formatINR(target.totalPaise)} wali pichli entry cancel kar doon?`;

  const undoWf = await deps.workflows.createWorkflow({
    merchantId: ctx.merchantId,
    sessionId: ctx.sessionId,
    createdByUserId: ctx.userId,
    type: 'UNDO',
    state: 'DRAFT',
    customerId: target.customerId,
    totalPaise: target.totalPaise,
    proposalJson: { targetWorkflowId: target.id, customerName },
  });
  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: undoWf.id,
    event: 'DELIVER_READBACK',
    readbackText: readback,
  });
  ctx.onProposalUpdate?.({
    workflowId: undoWf.id,
    type: 'UNDO',
    state: 'AWAITING_CONFIRMATION',
    customerId: target.customerId,
    customerName,
    lines: [],
    totalPaise: target.totalPaise,
    balanceAfterPaise: null,
    requiresApproval: false,
    approvalReasons: [],
    readbackText: readback,
  });
  return {
    ok: true,
    workflow_id: undoWf.id,
    state: 'AWAITING_CONFIRMATION',
    data: { proposal_id: undoWf.id, target_workflow_id: target.id },
    speakable: readback,
    lang_hint: ctx.langHint,
  };
}
