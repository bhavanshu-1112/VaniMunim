import { DomainError, toSafeErrorPayload } from '../errors.js';

describe('errors module', () => {
  it('maps DomainError to safe payload without stack trace', () => {
    const err = new DomainError({
      code: 'CONFIRMATION_NOT_VERIFIED',
      safeMessage: 'Confirmation required.',
      speakable: 'Pehle haan boliye.',
      langHint: 'hinglish',
      details: { proposalId: 'p1' },
    });
    const payload = toSafeErrorPayload(err);
    expect(payload).toEqual({
      code: 'CONFIRMATION_NOT_VERIFIED',
      message: 'Confirmation required.',
      speakable: 'Pehle haan boliye.',
      langHint: 'hinglish',
      details: { proposalId: 'p1' },
    });
    expect(JSON.stringify(payload)).not.toContain('at Object');
  });

  it('masks unknown errors as INTERNAL_ERROR', () => {
    const payload = toSafeErrorPayload(new Error('secret db connection string'));
    expect(payload.code).toBe('INTERNAL_ERROR');
    expect(payload.message).not.toContain('secret');
  });
});
