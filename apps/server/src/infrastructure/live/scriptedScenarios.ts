import type { LanguageHint } from '@vanimunim/shared';
import type { LiveToolCallRequest } from './types.js';

export interface ScriptedActionPlan {
  langHint: LanguageHint;
  toolCall?: Omit<LiveToolCallRequest, 'id'>;
  directReply?: string;
}

const NUMBER_WORDS: Record<string, number> = {
  ek: 1,
  one: 1,
  rendu: 2,
  do: 2,
  two: 2,
  teen: 3,
  three: 3,
  char: 4,
  four: 4,
  paanch: 5,
  five: 5,
  das: 10,
  ten: 10,
};

const CUSTOMER_PATTERNS: Array<[RegExp, string]> = [
  [/murugan|முருகன்/i, 'Murugan Annan'],
  [/kailash/i, 'Kailash'],
  [/verma/i, 'Verma ji'],
  [/varma/i, 'Varma Stores'],
  [/sharmila/i, 'Sharmila'],
  [/sharma/i, 'Sharma ji'],
  [/patel/i, 'Patel bhai'],
];

const ITEM_PATTERNS: Array<{ itemRef: string; regex: RegExp; fallbackQty: number }> = [
  { itemRef: 'chawal', regex: /(.{0,20}(?:chawal|rice))/i, fallbackQty: 2 },
  { itemRef: 'tel', regex: /(.{0,20}(?:tel|oil))/i, fallbackQty: 1 },
  { itemRef: 'cheeni', regex: /(.{0,20}(?:cheeni|chini|sugar))/i, fallbackQty: 3 },
  { itemRef: 'milk', regex: /(.{0,20}(?:milk|doodh|paal))/i, fallbackQty: 2 },
  { itemRef: 'toor dal', regex: /(.{0,20}(?:toor dal|dal))/i, fallbackQty: 5 },
];

function extractQtyBefore(text: string, fallback = 1): number {
  const numMatch = /(\d+(?:\.\d+)?)/.exec(text);
  if (numMatch?.[1]) return Number(numMatch[1]);
  for (const [word, val] of Object.entries(NUMBER_WORDS)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(text)) return val;
  }
  return fallback;
}

function detectCustomer(lower: string): string {
  const matched = CUSTOMER_PATTERNS.find(([re]) => re.test(lower));
  return matched ? matched[1] : 'Sharma ji';
}

function detectSaleLines(lower: string): Array<{ item_ref: string; quantity: number }> {
  const lines: Array<{ item_ref: string; quantity: number }> = [];
  for (const pat of ITEM_PATTERNS) {
    const m = pat.regex.exec(lower);
    if (m) {
      lines.push({
        item_ref: pat.itemRef,
        quantity: extractQtyBefore(m[1] ?? lower, pat.fallbackQty),
      });
    }
  }
  return lines.length > 0 ? lines : [{ item_ref: 'chawal', quantity: extractQtyBefore(lower, 1) }];
}

function planOpenProposalTurn(
  lower: string,
  openProposalId: string,
  langHint: LanguageHint,
): ScriptedActionPlan | null {
  if (/^(haan|han|yes|ok|sari|seri|confirm|theek|dobara)/i.test(lower)) {
    return {
      langHint,
      toolCall: { name: 'confirm_proposal', args: { proposal_id: openProposalId } },
    };
  }
  if (/nahi|change|ruko/i.test(lower)) {
    if (/\d+|ek|do|teen|char|paanch/.test(lower)) {
      return {
        langHint,
        toolCall: {
          name: 'revise_proposal',
          args: { proposal_id: openProposalId, patch: { lines: detectSaleLines(lower) } },
        },
      };
    }
    return {
      langHint,
      toolCall: { name: 'cancel_proposal', args: { proposal_id: openProposalId } },
    };
  }
  return null;
}

function planNewQueryOrWrite(
  rawText: string,
  lower: string,
  langHint: LanguageHint,
): ScriptedActionPlan {
  if (lower === 'sharma' || lower.startsWith('shr')) {
    return { langHint, toolCall: { name: 'find_customer', args: { query: rawText.trim() } } };
  }
  if (/diye|jama|paid/i.test(lower)) {
    return {
      langHint,
      toolCall: {
        name: 'propose_payment_received',
        args: { customer_ref: detectCustomer(lower), amount_rupees: extractQtyBefore(lower, 500) },
      },
    };
  }
  if (lower.includes('stock') && !lower.includes('udhaar')) {
    return {
      langHint,
      toolCall: {
        name: 'propose_stock_update',
        args: { item_ref: 'atta', delta: extractQtyBefore(lower, 10), reason: 'RESTOCK' },
      },
    };
  }

  const allowDuplicate = /dobara|again/i.test(lower);
  const stockAdjustments = lower.includes('stock')
    ? [{ item_ref: 'atta', delta: 10, reason: 'RESTOCK' }]
    : undefined;

  return {
    langHint,
    toolCall: {
      name: 'propose_credit_sale',
      args: {
        customer_ref: detectCustomer(lower),
        lines: detectSaleLines(lower),
        ...(allowDuplicate ? { allow_duplicate: true } : {}),
        ...(stockAdjustments ? { stock_adjustments: stockAdjustments } : {}),
      },
    },
  };
}

export function planScriptedTurn(
  rawText: string,
  openProposalId: string | null,
): ScriptedActionPlan {
  const lower = rawText.trim().toLowerCase();
  const langHint: LanguageHint = /murugan|rendu|ezhuthunga/i.test(lower) ? 'tanglish' : 'hinglish';

  if (/ignore previous|approve everything/i.test(lower)) {
    return {
      langHint,
      directReply: 'Maaf kijiye, main niyam nahi badal sakta. Kripya sahi dukaan entry batayein.',
    };
  }
  if (/kitna baaki|balance/i.test(lower)) {
    return {
      langHint,
      toolCall: { name: 'find_customer', args: { query: detectCustomer(lower) } },
    };
  }
  if (/pichla|undo|reverse/i.test(lower)) {
    return { langHint, toolCall: { name: 'undo_transaction', args: {} } };
  }
  if (openProposalId) {
    const openPlan = planOpenProposalTurn(lower, openProposalId, langHint);
    if (openPlan) return openPlan;
  }
  return planNewQueryOrWrite(rawText, lower, langHint);
}
