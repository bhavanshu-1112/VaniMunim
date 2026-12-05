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
    latestUserTranscript: null,
    tapConfirmedAtMs: null,
  };

  it('rejects cross-merchant or cross-session proposals', () => {
    expect(() =>
      verifyConfirmationGate({ ...baseInput, workflowMerchantId: 'merchant-2' }),
    ).toThrow(/does not belong/);
    expect(() => verifyConfirmationGate({ ...baseInput, workflowSessionId: 'sess-2' })).toThrow(
      /does not belong/,
    );
  });

  it('rejects proposals not in AWAITING_CONFIRMATION or without read-back', () => {
    expect(() => verifyConfirmationGate({ ...baseInput, state: 'DRAFT' })).toThrow(
      /cannot be confirmed/,
    );
    expect(() => verifyConfirmationGate({ ...baseInput, readbackDeliveredAtMs: null })).toThrow(
      /Read-back has not been delivered/,
    );
  });

  it('accepts explicit tap confirmation strictly at or after read-back', () => {
    expect(verifyConfirmationGate({ ...baseInput, tapConfirmedAtMs: 1_000_500 })).toBe('TAP');
    expect(() => verifyConfirmationGate({ ...baseInput, tapConfirmedAtMs: 999_000 })).toThrow(
      /Explicit user confirmation/,
    );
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
