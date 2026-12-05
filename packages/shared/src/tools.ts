import { z } from 'zod';
import {
  DomainErrorCodeSchema,
  LanguageHintSchema,
  UnitSchema,
  WorkflowStateSchema,
  WorkflowTypeSchema,
} from './primitives.js';

export const ToolNameSchema = z.enum([
  'find_customer',
  'find_item',
  'get_customer_balance',
  'check_stock',
  'propose_credit_sale',
  'propose_payment_received',
  'propose_stock_update',
  'revise_proposal',
  'confirm_proposal',
  'cancel_proposal',
  'undo_transaction',
  'get_daily_summary',
]);
export type ToolName = z.infer<typeof ToolNameSchema>;

export const FindCustomerArgsSchema = z.object({
  query: z.string().trim().min(1).max(120),
});

export const FindItemArgsSchema = z.object({
  query: z.string().trim().min(1).max(120),
});

export const GetCustomerBalanceArgsSchema = z.object({
  customer_id: z.string().trim().min(1).max(80),
});

export const CheckStockArgsSchema = z.object({
  item_id: z.string().trim().min(1).max(80),
});

export const SaleLineInputSchema = z.object({
  item_ref: z.string().trim().min(1).max(120),
  quantity: z.number().finite().positive().max(500),
});

export const StockAdjInputSchema = z.object({
  item_ref: z.string().trim().min(1).max(120),
  delta: z
    .number()
    .finite()
    .min(-500)
    .max(500)
    .refine((v) => v !== 0, 'delta must be non-zero'),
  reason: z.string().trim().min(1).max(80),
});

export const ProposeCreditSaleArgsSchema = z.object({
  customer_ref: z.string().trim().min(1).max(120),
  lines: z.array(SaleLineInputSchema).min(1).max(15),
  note: z.string().trim().max(200).optional(),
  allow_duplicate: z.boolean().optional(),
  stock_adjustments: z.array(StockAdjInputSchema).max(5).optional(),
});

export const ProposePaymentReceivedArgsSchema = z.object({
  customer_ref: z.string().trim().min(1).max(120),
  amount_rupees: z.number().finite().positive().max(100_000),
  note: z.string().trim().max(200).optional(),
});

export const ProposeStockUpdateArgsSchema = z.object({
  item_ref: z.string().trim().min(1).max(120),
  delta: z
    .number()
    .finite()
    .min(-500)
    .max(500)
    .refine((v) => v !== 0, 'delta must be non-zero'),
  reason: z.string().trim().min(1).max(80),
});

export const ReviseProposalArgsSchema = z.object({
  proposal_id: z.string().trim().min(1).max(80),
  patch: z.object({
    customer_ref: z.string().trim().min(1).max(120).optional(),
    lines: z.array(SaleLineInputSchema).min(1).max(15).optional(),
    amount_rupees: z.number().finite().positive().max(100_000).optional(),
    note: z.string().trim().max(200).optional(),
  }),
});

export const ConfirmProposalArgsSchema = z.object({
  proposal_id: z.string().trim().min(1).max(80),
});

export const CancelProposalArgsSchema = z.object({
  proposal_id: z.string().trim().min(1).max(80),
});

export const UndoTransactionArgsSchema = z.object({
  workflow_id: z.string().trim().min(1).max(80).optional(),
});

export const GetDailySummaryArgsSchema = z.object({});

export const TOOL_ARG_SCHEMAS = {
  find_customer: FindCustomerArgsSchema,
  find_item: FindItemArgsSchema,
  get_customer_balance: GetCustomerBalanceArgsSchema,
  check_stock: CheckStockArgsSchema,
  propose_credit_sale: ProposeCreditSaleArgsSchema,
  propose_payment_received: ProposePaymentReceivedArgsSchema,
  propose_stock_update: ProposeStockUpdateArgsSchema,
  revise_proposal: ReviseProposalArgsSchema,
  confirm_proposal: ConfirmProposalArgsSchema,
  cancel_proposal: CancelProposalArgsSchema,
  undo_transaction: UndoTransactionArgsSchema,
  get_daily_summary: GetDailySummaryArgsSchema,
} as const;

export const ProposalLineSnapshotSchema = z.object({
  itemId: z.string(),
  itemName: z.string(),
  unit: UnitSchema,
  quantityDisplay: z.string(),
  requestedQtyMilli: z.number().int(),
  unitPricePaise: z.number().int(),
  lineTotalPaise: z.number().int(),
});

export const ProposalSnapshotSchema = z.object({
  workflowId: z.string(),
  type: WorkflowTypeSchema,
  state: WorkflowStateSchema,
  customerId: z.string().nullable(),
  customerName: z.string().nullable(),
  lines: z.array(ProposalLineSnapshotSchema),
  totalPaise: z.number().int(),
  balanceAfterPaise: z.number().int().nullable(),
  readbackText: z.string().nullable(),
  clarificationOptions: z.array(z.object({ id: z.string(), label: z.string() })).optional(),
  requiresApproval: z.boolean().optional(),
  approvalReasons: z.array(z.string()).optional(),
  duplicateWarning: z.boolean().optional(),
});
export type ProposalSnapshot = z.infer<typeof ProposalSnapshotSchema>;

export const ToolResultSchema = z.object({
  ok: z.boolean(),
  data: z.record(z.string(), z.unknown()),
  speakable: z.string(),
  lang_hint: LanguageHintSchema,
  workflow_id: z.string().optional(),
  state: WorkflowStateSchema.optional(),
  proposal: ProposalSnapshotSchema.optional(),
  error_code: DomainErrorCodeSchema.optional(),
});
export type ToolResult = z.infer<typeof ToolResultSchema>;
