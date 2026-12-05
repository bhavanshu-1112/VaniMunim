import type { WorkflowState } from '@vanimunim/shared';
import { DomainError } from './errors.js';

export type WorkflowEvent =
  | 'REQUEST_CLARIFICATION'
  | 'CLARIFICATION_RESOLVED'
  | 'DELIVER_READBACK'
  | 'REVISE_PROPOSAL'
  | 'CANCEL'
  | 'REQUIRE_APPROVAL'
  | 'CONFIRM_COMMIT'
  | 'OWNER_APPROVE'
  | 'OWNER_REJECT'
  | 'EXPIRE'
  | 'REVERSE';

const TRANSITION_TABLE: Record<WorkflowState, Partial<Record<WorkflowEvent, WorkflowState>>> = {
  DRAFT: {
    REQUEST_CLARIFICATION: 'AWAITING_CLARIFICATION',
    DELIVER_READBACK: 'AWAITING_CONFIRMATION',
    CANCEL: 'CANCELLED',
  },
  AWAITING_CLARIFICATION: {
    CLARIFICATION_RESOLVED: 'DRAFT',
    CANCEL: 'CANCELLED',
    EXPIRE: 'EXPIRED',
  },
  AWAITING_CONFIRMATION: {
    REVISE_PROPOSAL: 'DRAFT',
    CANCEL: 'CANCELLED',
    REQUIRE_APPROVAL: 'AWAITING_APPROVAL',
    CONFIRM_COMMIT: 'COMMITTED',
    EXPIRE: 'EXPIRED',
  },
  AWAITING_APPROVAL: {
    OWNER_APPROVE: 'COMMITTED',
    OWNER_REJECT: 'REJECTED',
    EXPIRE: 'EXPIRED',
  },
  COMMITTED: {
    REVERSE: 'REVERSED',
  },
  CANCELLED: {},
  REJECTED: {},
  EXPIRED: {},
  REVERSED: {},
};

export function canTransitionWorkflow(current: WorkflowState, event: WorkflowEvent): boolean {
  return TRANSITION_TABLE[current][event] !== undefined;
}

export function transitionWorkflow(current: WorkflowState, event: WorkflowEvent): WorkflowState {
  const next = TRANSITION_TABLE[current][event];
  if (!next) {
    throw new DomainError({
      code: 'INVALID_STATE_TRANSITION',
      safeMessage: `Cannot apply event ${event} from workflow state ${current}.`,
      details: { current, event },
    });
  }
  return next;
}
