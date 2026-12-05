import type { ProposalSnapshot, ToolResult } from '@vanimunim/shared';
import {
  DomainError,
  evaluateCreditSaleRules,
  formatINR,
  formatQuantityDisplay,
  multiplyPaiseByMilliQty,
  rupeesToPaise,
  subPaise,
} from '../domain/index.js';
import type { CatalogRepository } from '../infrastructure/db/repositories/catalogRepo.js';
import type { WorkflowRepository } from '../infrastructure/db/repositories/workflowRepo.js';
import {
  buildUntrustedProposalNote,
  formatSaleLinesReadback,
  resolveCustomerOrThrow,
  resolveSaleLines,
  resolveStockAdjustments,
} from './proposalHelpers.js';
import { sanitizeUntrustedText, type ToolExecutionContext } from './sessionContext.js';

export interface ProposalDeps {
  catalog: CatalogRepository;
  workflows: WorkflowRepository;
}

function buildSaleSnapshot(params: {
  workflowId: string;
  type: 'CREDIT_SALE' | 'MULTI_ACTION';
  customerId: string;
  customerName: string;
  lines: Awaited<ReturnType<typeof resolveSaleLines>>;
  totalPaise: number;
  newBalancePaise: number;
  requiresOwnerApproval: boolean;
  approvalReasons: string[];
  readbackText: string;
}): ProposalSnapshot {
  return {
    workflowId: params.workflowId,
    type: params.type,
    state: 'AWAITING_CONFIRMATION',
    customerId: params.customerId,
    customerName: params.customerName,
    lines: params.lines.map((l) => ({
      itemId: l.itemId,
      itemName: l.itemName,
      unit: l.unit as ProposalSnapshot['lines'][number]['unit'],
      quantityDisplay: formatQuantityDisplay(l.requestedQtyMilli),
      requestedQtyMilli: l.requestedQtyMilli,
      unitPricePaise: l.unitPricePaise,
      lineTotalPaise: multiplyPaiseByMilliQty(l.unitPricePaise, l.requestedQtyMilli),
    })),
    totalPaise: params.totalPaise,
    balanceAfterPaise: params.newBalancePaise,
    requiresApproval: params.requiresOwnerApproval,
    approvalReasons: params.approvalReasons,
    readbackText: params.readbackText,
  };
}

export async function handleProposeCreditSale(
  deps: ProposalDeps,
  ctx: ToolExecutionContext,
  args: {
    customer_ref: string;
    lines: Array<{ item_ref: string; quantity: number }>;
    note?: string;
    allow_duplicate?: boolean;
    stock_adjustments?: Array<{ item_ref: string; delta: number; reason: string }>;
  },
): Promise<ToolResult> {
  const customer = await resolveCustomerOrThrow(deps.catalog, ctx.merchantId, args.customer_ref);
  const lines = await resolveSaleLines(deps.catalog, ctx.merchantId, args.lines);
  const stockAdjustments = args.stock_adjustments
    ? await resolveStockAdjustments(deps.catalog, ctx.merchantId, args.stock_adjustments)
    : [];

  const since = new Date(Date.now() - 10 * 60_000);
  const recentSales = await deps.workflows.listRecentCommittedSales(
    ctx.merchantId,
    customer.id,
    since,
  );
  const ruleRes = evaluateCreditSaleRules({
    customerId: customer.id,
    currentBalancePaise: customer.balancePaise,
    creditLimitPaise: customer.creditLimitPaise,
    lines,
    recentSales,
    nowMs: Date.now(),
    allowDuplicate: args.allow_duplicate,
  });

  const wfType = stockAdjustments.length > 0 ? 'MULTI_ACTION' : 'CREDIT_SALE';
  const linesText = formatSaleLinesReadback(lines);
  const stockText =
    stockAdjustments.length > 0
      ? ` aur stock update ${stockAdjustments.map((s) => `${s.itemName} +${formatQuantityDisplay(Math.abs(s.deltaMilli))} ${s.unit}`).join(', ')}`
      : '';
  const approvalHint = ruleRes.requiresOwnerApproval
    ? ' Ismein credit limit paar ho rahi hai, confirm ke baad owner approval lagega.'
    : '';
  const readback = `${sanitizeUntrustedText(customer.displayName)} ke khate mein ${linesText}, kul ${formatINR(ruleRes.totalPaise)}${stockText} likh doon?${approvalHint}`;

  const wf = await deps.workflows.createWorkflow({
    merchantId: ctx.merchantId,
    sessionId: ctx.sessionId,
    createdByUserId: ctx.userId,
    type: wfType,
    state: 'DRAFT',
    customerId: customer.id,
    totalPaise: ruleRes.totalPaise,
    proposalJson: {
      customerId: customer.id,
      customerName: customer.displayName,
      lines,
      stockAdjustments,
      requiresOwnerApproval: ruleRes.requiresOwnerApproval,
      approvalReasons: ruleRes.approvalReasons,
      ...buildUntrustedProposalNote(args.note),
    },
  });

  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: wf.id,
    event: 'DELIVER_READBACK',
    readbackText: readback,
  });

  ctx.onProposalUpdate?.(
    buildSaleSnapshot({
      workflowId: wf.id,
      type: wfType,
      customerId: customer.id,
      customerName: customer.displayName,
      lines,
      totalPaise: ruleRes.totalPaise,
      newBalancePaise: ruleRes.newBalancePaise,
      requiresOwnerApproval: ruleRes.requiresOwnerApproval,
      approvalReasons: ruleRes.approvalReasons,
      readbackText: readback,
    }),
  );

  return {
    ok: true,
    workflow_id: wf.id,
    state: 'AWAITING_CONFIRMATION',
    data: {
      proposal_id: wf.id,
      total_paise: ruleRes.totalPaise,
      requires_owner_approval: ruleRes.requiresOwnerApproval,
      approval_reasons: ruleRes.approvalReasons,
    },
    speakable: readback,
    lang_hint: ctx.langHint,
  };
}

export async function handleProposePaymentReceived(
  deps: ProposalDeps,
  ctx: ToolExecutionContext,
  args: { customer_ref: string; amount_rupees: number; note?: string },
): Promise<ToolResult> {
  const customer = await resolveCustomerOrThrow(deps.catalog, ctx.merchantId, args.customer_ref);
  const amountPaise = rupeesToPaise(args.amount_rupees.toFixed(2));
  const projectedBalance = subPaise(customer.balancePaise, amountPaise);
  const readback = `${sanitizeUntrustedText(customer.displayName)} se ${formatINR(amountPaise)} jama likh doon? Naya baaki ${formatINR(projectedBalance)} hoga.`;

  const wf = await deps.workflows.createWorkflow({
    merchantId: ctx.merchantId,
    sessionId: ctx.sessionId,
    createdByUserId: ctx.userId,
    type: 'PAYMENT_RECEIVED',
    state: 'DRAFT',
    customerId: customer.id,
    totalPaise: amountPaise,
    proposalJson: {
      customerId: customer.id,
      customerName: customer.displayName,
      amountPaise,
      ...buildUntrustedProposalNote(args.note),
    },
  });

  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: wf.id,
    event: 'DELIVER_READBACK',
    readbackText: readback,
  });

  ctx.onProposalUpdate?.({
    workflowId: wf.id,
    type: 'PAYMENT_RECEIVED',
    state: 'AWAITING_CONFIRMATION',
    customerId: customer.id,
    customerName: customer.displayName,
    lines: [],
    totalPaise: amountPaise,
    balanceAfterPaise: projectedBalance,
    requiresApproval: false,
    approvalReasons: [],
    readbackText: readback,
  });

  return {
    ok: true,
    workflow_id: wf.id,
    state: 'AWAITING_CONFIRMATION',
    data: { proposal_id: wf.id, amount_paise: amountPaise },
    speakable: readback,
    lang_hint: ctx.langHint,
  };
}

export async function handleProposeStockUpdate(
  deps: ProposalDeps,
  ctx: ToolExecutionContext,
  args: { item_ref: string; delta: number; reason: string },
): Promise<ToolResult> {
  const adjustments = await resolveStockAdjustments(deps.catalog, ctx.merchantId, [args]);
  const adj = adjustments[0];
  if (!adj) {
    throw new DomainError({ code: 'ENTITY_NOT_FOUND', safeMessage: 'Item not found.' });
  }
  const verb = adj.deltaMilli >= 0 ? 'badha doon' : 'ghata doon';
  const readback = `${sanitizeUntrustedText(adj.itemName)} ka stock ${formatQuantityDisplay(Math.abs(adj.deltaMilli))} ${adj.unit} ${verb}?`;

  const wf = await deps.workflows.createWorkflow({
    merchantId: ctx.merchantId,
    sessionId: ctx.sessionId,
    createdByUserId: ctx.userId,
    type: 'STOCK_UPDATE',
    state: 'DRAFT',
    customerId: null,
    totalPaise: 0,
    proposalJson: { adjustments },
  });
  await deps.workflows.transitionAndMarkReadback({
    merchantId: ctx.merchantId,
    workflowId: wf.id,
    event: 'DELIVER_READBACK',
    readbackText: readback,
  });
  ctx.onProposalUpdate?.({
    workflowId: wf.id,
    type: 'STOCK_UPDATE',
    state: 'AWAITING_CONFIRMATION',
    customerId: null,
    customerName: null,
    lines: [],
    totalPaise: 0,
    balanceAfterPaise: null,
    requiresApproval: false,
    approvalReasons: [],
    readbackText: readback,
  });
  return {
    ok: true,
    workflow_id: wf.id,
    state: 'AWAITING_CONFIRMATION',
    data: { proposal_id: wf.id },
    speakable: readback,
    lang_hint: ctx.langHint,
  };
}
