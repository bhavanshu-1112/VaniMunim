import type { WorkflowState } from '@vanimunim/shared';
import { canTransitionWorkflow, transitionWorkflow, type WorkflowEvent } from '../stateMachine.js';

describe('workflow state machine (100% branch coverage)', () => {
  const validTransitions: Array<[WorkflowState, WorkflowEvent, WorkflowState]> = [
    ['DRAFT', 'REQUEST_CLARIFICATION', 'AWAITING_CLARIFICATION'],
    ['DRAFT', 'DELIVER_READBACK', 'AWAITING_CONFIRMATION'],
    ['DRAFT', 'CANCEL', 'CANCELLED'],
    ['AWAITING_CLARIFICATION', 'CLARIFICATION_RESOLVED', 'DRAFT'],
    ['AWAITING_CLARIFICATION', 'CANCEL', 'CANCELLED'],
    ['AWAITING_CLARIFICATION', 'EXPIRE', 'EXPIRED'],
    ['AWAITING_CONFIRMATION', 'REVISE_PROPOSAL', 'DRAFT'],
    ['AWAITING_CONFIRMATION', 'CANCEL', 'CANCELLED'],
    ['AWAITING_CONFIRMATION', 'REQUIRE_APPROVAL', 'AWAITING_APPROVAL'],
    ['AWAITING_CONFIRMATION', 'CONFIRM_COMMIT', 'COMMITTED'],
    ['AWAITING_CONFIRMATION', 'EXPIRE', 'EXPIRED'],
    ['AWAITING_APPROVAL', 'OWNER_APPROVE', 'COMMITTED'],
    ['AWAITING_APPROVAL', 'OWNER_REJECT', 'REJECTED'],
    ['AWAITING_APPROVAL', 'EXPIRE', 'EXPIRED'],
    ['COMMITTED', 'REVERSE', 'REVERSED'],
  ];

  it.each(validTransitions)('%s + %s -> %s', (from, event, to) => {
    expect(canTransitionWorkflow(from, event)).toBe(true);
    expect(transitionWorkflow(from, event)).toBe(to);
  });

  it('rejects invalid transitions including terminal states', () => {
    expect(canTransitionWorkflow('DRAFT', 'CONFIRM_COMMIT')).toBe(false);
    expect(() => transitionWorkflow('DRAFT', 'CONFIRM_COMMIT')).toThrow(
      /INVALID_STATE_TRANSITION|Cannot apply/,
    );
    expect(() => transitionWorkflow('CANCELLED', 'DELIVER_READBACK')).toThrow();
    expect(() => transitionWorkflow('REJECTED', 'OWNER_APPROVE')).toThrow();
    expect(() => transitionWorkflow('EXPIRED', 'CONFIRM_COMMIT')).toThrow();
    expect(() => transitionWorkflow('REVERSED', 'REVERSE')).toThrow();
  });
});
