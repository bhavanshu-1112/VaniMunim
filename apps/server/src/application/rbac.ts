import type { ToolName, UserRole } from '@vanimunim/shared';
import { DomainError } from '../domain/index.js';

const COUNTER_TOOLS: ReadonlySet<ToolName> = new Set([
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

const ROLE_TOOL_ALLOWLIST: Record<UserRole, ReadonlySet<ToolName>> = {
  shopkeeper: COUNTER_TOOLS,
  owner: COUNTER_TOOLS,
};

export function assertToolAllowed(role: UserRole, toolName: ToolName): void {
  const allowed = ROLE_TOOL_ALLOWLIST[role];
  if (!allowed.has(toolName)) {
    throw new DomainError({
      code: 'FORBIDDEN',
      safeMessage: `Role ${role} is not permitted to invoke ${toolName}.`,
    });
  }
}

export function assertOwnerRole(role: UserRole): void {
  if (role !== 'owner') {
    throw new DomainError({
      code: 'FORBIDDEN',
      safeMessage: 'Owner role is required for approval decisions.',
      speakable: 'Yeh approval sirf malik (owner) kar sakte hain.',
      langHint: 'hinglish',
    });
  }
}
