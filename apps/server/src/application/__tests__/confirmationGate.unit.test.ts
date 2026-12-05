import { verifyConfirmationGate } from '../confirmationGate.js';

describe('confirmationGate (100% branch coverage)', () => {
  const baseInput = {
    workflowId: 'wf-1',
    workflowMerchantId: 'merchant-1',
    workflowSessionId: 'sess-1',
    sessionMerchantId: 'merchant-1',
    sessionId: 'sess-1',
    state: 'AWAITING_CONFIRMATION' as const,
    readbackDeliveredAtMs: 1_000_000,
    expiresAtMs: 2_000_000,
    nowMs: 1_000_500,
    latestUserTranscript: null,
    tapConfirmation: null,
  };

  it('rejects cross-merchant, cross-session, expired, or wrong-state proposals', () => {
    expect(() =>
      verifyConfirmationGate({ ...baseInput, workflowMerchantId: 'merchant-2' }),
    ).toThrow(/does not belong/);
    expect(() => verifyConfirmationGate({ ...baseInput, workflowSessionId: 'sess-2' })).toThrow(
      /does not belong/,
    );
    expect(() => verifyConfirmationGate({ ...baseInput, state: 'DRAFT' })).toThrow(
      /cannot be confirmed/,
    );
    expect(() => verifyConfirmationGate({ ...baseInput, nowMs: 2_500_000 })).toThrow(/expired/);
    expect(() => verifyConfirmationGate({ ...baseInput, readbackDeliveredAtMs: null })).toThrow(
      /Read-back has not been delivered/,
    );
  });

  it('accepts tap confirmation bound to matching proposalId at or after read-back', () => {
    expect(
      verifyConfirmationGate({
        ...baseInput,
        tapConfirmation: { proposalId: 'wf-1', timestampMs: 1_000_500 },
      }),
    ).toBe('TAP');

    expect(() =>
      verifyConfirmationGate({
        ...baseInput,
        tapConfirmation: { proposalId: 'wf-other', timestampMs: 1_000_500 },
      }),
    ).toThrow(/Explicit user confirmation/);

    expect(() =>
      verifyConfirmationGate({
        ...baseInput,
        tapConfirmation: { proposalId: 'wf-1', timestampMs: 999_000 },
      }),
    ).toThrow(/Explicit user confirmation/);
  });

  it('accepts affirmative transcript at or after read-back, rejects stale or negative', () => {
    expect(
      verifyConfirmationGate({
        ...baseInput,
        latestUserTranscript: { text: 'haan likh do', timestampMs: 1_000_200 },
      }),
    ).toBe('VOICE');

    expect(() =>
      verifyConfirmationGate({
        ...baseInput,
        latestUserTranscript: { text: 'haan', timestampMs: 999_000 },
      }),
    ).toThrow(/Explicit user confirmation/);

    expect(() =>
      verifyConfirmationGate({
        ...baseInput,
        latestUserTranscript: { text: 'nahi ruko', timestampMs: 1_000_200 },
      }),
    ).toThrow(/Explicit user confirmation/);
  });
});
