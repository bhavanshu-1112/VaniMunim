import type { WorkflowState } from '@vanimunim/shared';
import { DomainError, classifyConfirmationIntent } from '../domain/index.js';

export interface ConfirmationGateInput {
  workflowId: string;
  workflowMerchantId: string;
  workflowSessionId: string;
  sessionMerchantId: string;
  sessionId: string;
  state: WorkflowState;
  readbackDeliveredAtMs: number | null;
  expiresAtMs?: number | null;
  nowMs?: number;
  latestUserTranscript?: { text: string; timestampMs: number } | null;
  tapConfirmation?: { proposalId: string; timestampMs: number } | null;
}

function assertGatePreconditions(input: ConfirmationGateInput): number {
  if (
    input.workflowMerchantId !== input.sessionMerchantId ||
    input.workflowSessionId !== input.sessionId
  ) {
    throw new DomainError({
      code: 'CONFIRMATION_NOT_VERIFIED',
      safeMessage: 'Proposal does not belong to this active session.',
    });
  }
  if (input.state !== 'AWAITING_CONFIRMATION') {
    throw new DomainError({
      code: 'CONFIRMATION_NOT_VERIFIED',
      safeMessage: `Proposal cannot be confirmed from state ${input.state}.`,
    });
  }
  if (input.expiresAtMs && (input.nowMs ?? Date.now()) > input.expiresAtMs) {
    throw new DomainError({
      code: 'CONFIRMATION_NOT_VERIFIED',
      safeMessage: 'Proposal has expired.',
    });
  }
  if (input.readbackDeliveredAtMs === null) {
    throw new DomainError({
      code: 'CONFIRMATION_NOT_VERIFIED',
      safeMessage: 'Read-back has not been delivered yet.',
      speakable: 'Pehle main bill padh kar suna deta hoon, phir confirm kijiye.',
      langHint: 'hinglish',
    });
  }
  return input.readbackDeliveredAtMs;
}

export function verifyConfirmationGate(input: ConfirmationGateInput): 'VOICE' | 'TAP' {
  const readbackAt = assertGatePreconditions(input);
  const tap = input.tapConfirmation;
  if (tap && tap.proposalId === input.workflowId && tap.timestampMs >= readbackAt) {
    return 'TAP';
  }
  const transcript = input.latestUserTranscript;
  if (
    transcript &&
    transcript.timestampMs >= readbackAt &&
    classifyConfirmationIntent(transcript.text) === 'AFFIRMATIVE'
  ) {
    return 'VOICE';
  }
  throw new DomainError({
    code: 'CONFIRMATION_NOT_VERIFIED',
    safeMessage: 'Explicit user confirmation after read-back is required.',
    speakable: 'Kripya haan bol kar ya Confirm button daba kar confirm karein.',
    langHint: 'hinglish',
  });
}
