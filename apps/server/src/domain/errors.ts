import type { DomainErrorCode, LanguageHint } from '@vanimunim/shared';

export interface DomainErrorOptions {
  code: DomainErrorCode;
  safeMessage: string;
  speakable?: string;
  langHint?: LanguageHint;
  details?: Record<string, string | number | boolean>;
}

export interface SafeErrorPayload {
  code: DomainErrorCode;
  message: string;
  speakable: string;
  langHint: LanguageHint;
  details?: Record<string, string | number | boolean>;
}

export class DomainError extends Error {
  public readonly code: DomainErrorCode;
  public readonly safeMessage: string;
  public readonly speakable: string;
  public readonly langHint: LanguageHint;
  public readonly details?: Record<string, string | number | boolean>;

  constructor(opts: DomainErrorOptions) {
    super(opts.safeMessage);
    this.name = 'DomainError';
    this.code = opts.code;
    this.safeMessage = opts.safeMessage;
    this.speakable = opts.speakable ?? opts.safeMessage;
    this.langHint = opts.langHint ?? 'en';
    this.details = opts.details;
  }

  public toSafePayload(): SafeErrorPayload {
    return {
      code: this.code,
      message: this.safeMessage,
      speakable: this.speakable,
      langHint: this.langHint,
      ...(this.details ? { details: this.details } : {}),
    };
  }
}

export function toSafeErrorPayload(err: unknown): SafeErrorPayload {
  if (err instanceof DomainError) {
    return err.toSafePayload();
  }
  return {
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred. Please try again.',
    speakable: 'Sorry, something went wrong. Please try again.',
    langHint: 'en',
  };
}
