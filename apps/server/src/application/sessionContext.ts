import type {
  LanguageHint,
  ProposalSnapshot,
  TimelineStepEvent,
  UserRole,
} from '@vanimunim/shared';

export interface TapConfirmationProof {
  proposalId: string;
  timestampMs: number;
}

export interface ToolExecutionContext {
  merchantId: string;
  sessionId: string;
  userId: string;
  role: UserRole;
  langHint: LanguageHint;
  toolCallId: string;
  latestUserTranscript?: { text: string; timestampMs: number } | null;
  tapConfirmation?: TapConfirmationProof | null;
  onProposalUpdate?: (proposal: ProposalSnapshot | null) => void;
  onTimelineStep?: (step: TimelineStepEvent) => void;
}

export interface UntrustedDbData {
  __untrusted_db_data: true;
  value: string;
}

export function sanitizeUntrustedText(raw: string): string {
  let clean = '';
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code >= 32 && code !== 127) {
      clean += raw[i];
    }
  }
  return clean.slice(0, 200);
}

export function wrapUntrustedDbText(value: string): UntrustedDbData {
  return { __untrusted_db_data: true, value: sanitizeUntrustedText(value) };
}

export const wrapUntrustedText = wrapUntrustedDbText;

export function unwrapDbText(val: unknown): string {
  if (typeof val === 'string') return sanitizeUntrustedText(val);
  if (val && typeof val === 'object' && 'value' in val) {
    const inner = (val as { value?: unknown }).value;
    return typeof inner === 'string' ? sanitizeUntrustedText(inner) : '';
  }
  return '';
}

export function toLangHint(lang: string): LanguageHint {
  if (
    lang === 'hi' ||
    lang === 'hinglish' ||
    lang === 'ta' ||
    lang === 'tanglish' ||
    lang === 'en'
  ) {
    return lang;
  }
  return 'hinglish';
}
