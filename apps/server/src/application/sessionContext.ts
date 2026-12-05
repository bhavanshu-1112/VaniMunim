import type {
  LanguageHint,
  ProposalSnapshot,
  TimelineStepEvent,
  UserRole,
} from '@vanimunim/shared';

export interface ToolExecutionContext {
  merchantId: string;
  sessionId: string;
  userId: string;
  role: UserRole;
  langHint: LanguageHint;
  toolCallId: string;
  latestUserTranscript?: { text: string; timestampMs: number } | null;
  tapConfirmedAtMs?: number | null;
  onProposalUpdate?: (proposal: ProposalSnapshot | null) => void;
  onTimelineStep?: (step: TimelineStepEvent) => void;
}

export interface UntrustedDbData {
  __untrusted_db_data: true;
  value: string;
}

export function wrapUntrustedDbText(value: string): UntrustedDbData {
  return { __untrusted_db_data: true, value };
}

export const wrapUntrustedText = wrapUntrustedDbText;

export function unwrapDbText(val: unknown): string {
  if (typeof val === 'string') return val;
  if (val && typeof val === 'object' && 'value' in val) {
    const inner = (val as { value?: unknown }).value;
    return typeof inner === 'string' ? inner : '';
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
