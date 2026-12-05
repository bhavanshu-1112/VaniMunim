import { DomainError } from './errors.js';
import { addPaise, formatINR, multiplyPaiseByMilliQty } from './money.js';
import { formatQuantityDisplay } from './quantity.js';

export interface RuleLimits {
  maxLinesPerProposal: number;
  maxQtyMilliPerLine: number;
  maxTotalPaise: number;
  largeAmountApprovalPaise: number;
  duplicateWindowMinutes: number;
  undoWindowMinutes: number;
}

export const DEFAULT_RULE_LIMITS: RuleLimits = {
  maxLinesPerProposal: 15,
  maxQtyMilliPerLine: 500_000, // 500 units
  maxTotalPaise: 5_000_000, // ₹50,000 hard cap per proposal
  largeAmountApprovalPaise: 500_000, // ₹5,000 requires owner approval
  duplicateWindowMinutes: 5,
  undoWindowMinutes: 15,
};

export interface SaleLineInput {
  itemId: string;
  itemName: string;
  unit: string;
  requestedQtyMilli: number;
  availableStockMilli: number;
  unitPricePaise: number;
}

export interface DuplicateSignature {
  customerId: string;
  linesKey: string;
  createdAtMs: number;
}

export interface CreditSaleEvalInput {
  customerId: string;
  currentBalancePaise: number;
  creditLimitPaise: number;
  lines: ReadonlyArray<SaleLineInput>;
  recentSales: ReadonlyArray<DuplicateSignature>;
  nowMs: number;
  allowDuplicate?: boolean;
  limits?: RuleLimits;
}

export interface CreditSaleEvalResult {
  totalPaise: number;
  newBalancePaise: number;
  requiresOwnerApproval: boolean;
  approvalReasons: Array<'OVER_CREDIT_LIMIT' | 'LARGE_AMOUNT'>;
  duplicateWarning: boolean;
  linesKey: string;
}

export function buildLinesKey(
  lines: ReadonlyArray<{ itemId: string; requestedQtyMilli: number }>,
): string {
  return [...lines]
    .sort((a, b) => a.itemId.localeCompare(b.itemId))
    .map((l) => `${l.itemId}:${l.requestedQtyMilli}`)
    .join('|');
}

function validateLineStockAndCaps(line: SaleLineInput, limits: RuleLimits): number {
  if (line.requestedQtyMilli <= 0 || line.requestedQtyMilli > limits.maxQtyMilliPerLine) {
    throw new DomainError({
      code: 'CAP_EXCEEDED',
      safeMessage: `Quantity for ${line.itemName} must be positive and within counter cap.`,
    });
  }
  if (line.requestedQtyMilli > line.availableStockMilli) {
    const avail = formatQuantityDisplay(line.availableStockMilli);
    throw new DomainError({
      code: 'INSUFFICIENT_STOCK',
      safeMessage: `Only ${avail} ${line.unit} of ${line.itemName} is in stock.`,
      speakable: `${line.itemName} sirf ${avail} ${line.unit} bacha hai. Kya utna likh doon?`,
      langHint: 'hinglish',
      details: {
        itemId: line.itemId,
        availableQtyMilli: line.availableStockMilli,
        requestedQtyMilli: line.requestedQtyMilli,
      },
    });
  }
  return multiplyPaiseByMilliQty(line.unitPricePaise, line.requestedQtyMilli);
}

export function evaluateCreditSaleRules(input: CreditSaleEvalInput): CreditSaleEvalResult {
  const limits = input.limits ?? DEFAULT_RULE_LIMITS;
  if (input.lines.length === 0 || input.lines.length > limits.maxLinesPerProposal) {
    throw new DomainError({
      code: 'CAP_EXCEEDED',
      safeMessage: `Proposal must have between 1 and ${limits.maxLinesPerProposal} lines.`,
    });
  }

  let totalPaise = 0;
  for (const line of input.lines) {
    totalPaise = addPaise(totalPaise, validateLineStockAndCaps(line, limits));
  }
  if (totalPaise > limits.maxTotalPaise) {
    throw new DomainError({
      code: 'CAP_EXCEEDED',
      safeMessage: `Sale total ${formatINR(totalPaise)} exceeds single-bill cap.`,
    });
  }

  const linesKey = buildLinesKey(input.lines);
  const windowMs = limits.duplicateWindowMinutes * 60_000;
  const isDup = input.recentSales.some(
    (s) =>
      s.customerId === input.customerId &&
      s.linesKey === linesKey &&
      input.nowMs - s.createdAtMs <= windowMs,
  );
  if (isDup && !input.allowDuplicate) {
    throw new DomainError({
      code: 'DUPLICATE_TRANSACTION',
      safeMessage: 'A matching entry was just recorded. Confirm explicitly to repeat it.',
      speakable: 'Yehi entry abhi kuch der pehle hui thi. Kya dobara likhna hai?',
      langHint: 'hinglish',
    });
  }

  const newBalancePaise = addPaise(input.currentBalancePaise, totalPaise);
  const approvalReasons: Array<'OVER_CREDIT_LIMIT' | 'LARGE_AMOUNT'> = [];
  if (newBalancePaise > input.creditLimitPaise) {
    approvalReasons.push('OVER_CREDIT_LIMIT');
  }
  if (totalPaise >= limits.largeAmountApprovalPaise) {
    approvalReasons.push('LARGE_AMOUNT');
  }

  return {
    totalPaise,
    newBalancePaise,
    requiresOwnerApproval: approvalReasons.length > 0,
    approvalReasons,
    duplicateWarning: isDup,
    linesKey,
  };
}

export function evaluateUndoRules(params: {
  committedAtMs: number;
  nowMs: number;
  alreadyReversed: boolean;
  undoWindowMinutes?: number;
}): void {
  if (params.alreadyReversed) {
    throw new DomainError({
      code: 'INVALID_STATE_TRANSITION',
      safeMessage: 'This transaction has already been reversed.',
    });
  }
  const windowMin = params.undoWindowMinutes ?? DEFAULT_RULE_LIMITS.undoWindowMinutes;
  if (params.nowMs - params.committedAtMs > windowMin * 60_000) {
    throw new DomainError({
      code: 'UNDO_WINDOW_EXPIRED',
      safeMessage: `Undo window of ${windowMin} minutes has expired.`,
      speakable: `Maaf kijiye, ${windowMin} minute ke baad entry cancel nahi ho sakti.`,
      langHint: 'hinglish',
    });
  }
}
